/**
 * 核心決策引擎與資料驗證單元測試（零外部依賴，直接以 `node tests/engine.test.js` 執行）
 */
'use strict';

const assert = require('node:assert/strict');
const Data = require('../js/data.js');
const Engine = require('../js/engine.js');

let passed = 0;
function test(name, fn) {
    try {
        fn();
        passed++;
        console.log(`  PASS  ${name}`);
    } catch (err) {
        console.error(`  FAIL  ${name}`);
        console.error(err);
        process.exitCode = 1;
    }
}

console.log('Running meal-picker engine unit tests...\n');

test('escapeHTML 應完整跳脫 XSS 危險字元', () => {
    const payload = `<img src=x onerror="alert('xss')"> & 'test'`;
    const escaped = Engine.escapeHTML(payload);
    assert.equal(
        escaped,
        '&lt;img src=x onerror=&quot;alert(&#39;xss&#39;)&quot;&gt; &amp; &#39;test&#39;'
    );
    assert.ok(!escaped.includes('<img'));
});

test('detectMealTimeByHour 應依小時正確判斷早/午/晚/宵夜', () => {
    assert.equal(Engine.detectMealTimeByHour(7), '早餐');
    assert.equal(Engine.detectMealTimeByHour(10), '早餐');
    assert.equal(Engine.detectMealTimeByHour(12), '午餐');
    assert.equal(Engine.detectMealTimeByHour(18), '晚餐');
    assert.equal(Engine.detectMealTimeByHour(22), '宵夜');
    assert.equal(Engine.detectMealTimeByHour(1), '宵夜');
});

test('sortHistoryDesc 應將亂序用餐紀錄按日期與時間由新到舊排序', () => {
    const unsorted = [
        { id: '1', date: '2026-12-10', time: '08:30' },
        { id: '2', date: '2026-12-12', time: '12:10' },
        { id: '3', date: '2026-12-10', time: '19:00' },
        { id: '4', date: '2026-12-12', time: '08:00' }
    ];
    const sorted = Engine.sortHistoryDesc(unsorted);
    assert.deepEqual(sorted.map(r => r.id), ['2', '4', '3', '1']);
});

test('sanitizeMenuItem 應過濾非法 ID 字元並自動升級舊版韓式泡菜鍋分類', () => {
    const legacyItem = {
        id: "tku_9",
        name: '北新路韓式泡菜豆腐鍋 (附白飯)',
        zone: '北新路',
        cuisine: '日式料理',
        price: 145,
        calories: 660,
        stars: 4,
        mealTimes: ['午餐', '晚餐']
    };
    const cleaned = Engine.sanitizeMenuItem(legacyItem);
    assert.equal(cleaned.cuisine, '韓式/鍋物');

    const maliciousIdItem = Engine.sanitizeMenuItem({
        id: `bad'id");alert(1)//`,
        name: '水源街鴨肉飯',
        price: 95,
        calories: 620,
        stars: 9,
        mealTimes: ['無效時段']
    });
    assert.ok(/^[a-zA-Z0-9_-]+$/.test(maliciousIdItem.id));
    assert.equal(maliciousIdItem.stars, 5);
    assert.deepEqual(maliciousIdItem.mealTimes, ['早餐', '午餐', '晚餐', '宵夜']);
});

test('validateBackupPayload 應拒絕損毀資料並正確清理合法備份', () => {
    assert.equal(Engine.validateBackupPayload(null).ok, false);
    assert.equal(Engine.validateBackupPayload({ foo: 'bar' }).ok, false);

    const valid = Engine.validateBackupPayload({
        settings: { dailyBudget: 350, dailyCalTarget: 1800 },
        menu: Data.DEFAULT_MENU,
        history: [
            { id: 'r1', date: '2026-12-12', time: '12:00', mealTime: '午餐', name: '雞腿便當', zone: '大學城', cuisine: '便當飯類', price: 115, calories: 840, stars: 3 }
        ]
    });
    assert.equal(valid.ok, true);
    assert.equal(valid.data.menu.length, 18);
    assert.equal(valid.data.history.length, 1);
    assert.equal(valid.data.settings.dailyBudget, 350);
});

test('getSummaryStats 應正確計算今日餘額、近 7 日花費與營養均衡分數', () => {
    const baseDate = new Date(2026, 11, 12, 14, 0, 0); // 2026-12-12
    const today = Engine.getDateStrOffset(0, baseDate);
    const twoDaysAgo = Engine.getDateStrOffset(-2, baseDate);
    const tenDaysAgo = Engine.getDateStrOffset(-10, baseDate);

    const history = [
        { id: 'a', date: today, time: '08:30', price: 80, calories: 500, stars: 4 },
        { id: 'b', date: today, time: '12:30', price: 130, calories: 600, stars: 5 },
        { id: 'c', date: twoDaysAgo, time: '19:00', price: 150, calories: 750, stars: 3 },
        { id: 'old', date: tenDaysAgo, time: '19:00', price: 200, calories: 900, stars: 3 }
    ];

    const stats = Engine.getSummaryStats({
        history,
        dailyBudget: 300,
        dailyCalTarget: 2000,
        baseDate
    });

    assert.equal(stats.todaySpent, 210);
    assert.equal(stats.remainBudget, 90);
    assert.equal(stats.todayCal, 1100);
    assert.equal(stats.remainCal, 900);
    assert.equal(stats.weekRecords.length, 3);
    assert.equal(stats.weekSpent, 360);
    assert.equal(stats.nutritionScore, 75); // avg stars (4+5+3+3)/4 = 3.75 -> 75
});

test('pickMealWithSmartAlgorithm 重抽時應排除上一家 (excludeMealId)，並避開近兩餐重複店家', () => {
    const candidates = [
        { id: 'm1', name: '餐點A', zone: '大學城', cuisine: '便當飯類', price: 100, calories: 600, stars: 4 },
        { id: 'm2', name: '餐點B', zone: '水源街', cuisine: '麵食小吃', price: 100, calories: 600, stars: 4 }
    ];

    // 測試「換一家重抽」排除 m1 後必定抽中 m2
    for (let i = 0; i < 10; i++) {
        const res = Engine.pickMealWithSmartAlgorithm({
            candidates,
            history: [],
            stats: { remainBudget: 200, remainCal: 1200, nutritionScore: 80 },
            smartWeightEnabled: true,
            excludeMealId: 'm1'
        });
        assert.equal(res.meal.id, 'm2');
    }

    // 測試排除近兩餐剛吃過的餐點A
    const recentHistory = [
        { id: 'h1', date: '2026-12-12', time: '12:00', name: '餐點A', price: 100, calories: 600, stars: 4 }
    ];
    for (let i = 0; i < 10; i++) {
        const res = Engine.pickMealWithSmartAlgorithm({
            candidates,
            history: recentHistory,
            stats: { remainBudget: 200, remainCal: 1200, nutritionScore: 80 },
            smartWeightEnabled: true
        });
        assert.equal(res.meal.id, 'm2');
    }
});

test('pickMealWithSmartAlgorithm 當候選餐點超出剩餘預算時應誠實回傳 warn 提示而非誤導文案', () => {
    const expensiveOnly = [
        { id: 'exp1', name: '豪華鮭魚丼', zone: '大田寮/英專路', cuisine: '日式料理', price: 185, calories: 690, stars: 5 }
    ];
    const res = Engine.pickMealWithSmartAlgorithm({
        candidates: expensiveOnly,
        history: [],
        stats: { remainBudget: 90, remainCal: 900, nutritionScore: 80 },
        smartWeightEnabled: true
    });
    assert.equal(res.tone, 'warn');
    assert.ok(res.reason.includes('超出今日剩餘預算 $95'));
});

console.log(`\nCompleted: ${passed} test(s) passed.`);

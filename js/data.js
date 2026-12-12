/**
 * 資料常數、淡江大學周邊預設口袋名單與一週範例資料集
 * 同時支援瀏覽器全域 (window.MealPickerData) 與 Node.js 測試環境 (module.exports)
 */
(function (root, factory) {
    if (typeof module !== 'undefined' && module.exports) {
        module.exports = factory();
    } else {
        root.MealPickerData = factory();
    }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    'use strict';

    const STORAGE_KEYS = {
        MENU: 'tku_dining_menu_v2',
        HISTORY: 'tku_dining_history_v2',
        SETTINGS: 'tku_dining_settings_v2'
    };

    const ZONES = [
        { value: '大學城', label: '🏫 大學城（步行 3 分）', shortLabel: '🏫 大學城' },
        { value: '水源街', label: '🍜 水源街（步行 5 分）', shortLabel: '🍜 水源街' },
        { value: '北新路', label: '🍱 北新路（步行 8 分）', shortLabel: '🍱 北新路' },
        { value: '大田寮/英專路', label: '🛵 大田寮/英專路（騎車/步行 12 分）', shortLabel: '🛵 大田寮/英專路' }
    ];

    const CUISINES = [
        { value: '便當飯類', label: '🍱 便當飯類' },
        { value: '麵食小吃', label: '🍜 麵食小吃' },
        { value: '健康餐盒', label: '🥗 健康餐盒' },
        { value: '日式料理', label: '🍣 日式料理' },
        { value: '韓式/鍋物', label: '🍲 韓式/鍋物' },
        { value: '早午餐輕食', label: '🥪 早午餐輕食' },
        { value: '超商/其他', label: '🏪 超商/其他' }
    ];

    const MEAL_TIMES = [
        { value: '早餐', label: '🌅 早餐' },
        { value: '午餐', label: '☀️ 午餐' },
        { value: '晚餐', label: '🌙 晚餐' },
        { value: '宵夜', label: '🦉 宵夜' }
    ];

    // 內建 18 筆淡江大學四大生活圈代表餐點（含適用餐期與營養均衡星等 1~5）
    const DEFAULT_MENU = [
        // 大學城（步行 3 分）
        { id: 'tku_1', name: '大學城招牌炸雞腿便當', zone: '大學城', cuisine: '便當飯類', price: 115, calories: 840, stars: 3, mealTimes: ['午餐', '晚餐'] },
        { id: 'tku_2', name: '大學城舒肥雞胸藜麥健康盒', zone: '大學城', cuisine: '健康餐盒', price: 130, calories: 480, stars: 5, mealTimes: ['午餐', '晚餐'] },
        { id: 'tku_3', name: '大學城花生厚片＋里肌蛋吐司套餐', zone: '大學城', cuisine: '早午餐輕食', price: 85, calories: 560, stars: 3, mealTimes: ['早餐', '午餐'] },
        { id: 'tku_4', name: '大學城日式唐揚雞咖哩飯', zone: '大學城', cuisine: '日式料理', price: 135, calories: 860, stars: 3, mealTimes: ['午餐', '晚餐'] },

        // 水源街（步行 5 分）
        { id: 'tku_5', name: '水源街紅燒半筋半肉牛肉麵', zone: '水源街', cuisine: '麵食小吃', price: 150, calories: 750, stars: 4, mealTimes: ['午餐', '晚餐'] },
        { id: 'tku_6', name: '水源街雙拼燒臘飯 (油雞＋叉燒)', zone: '水源街', cuisine: '便當飯類', price: 120, calories: 810, stars: 3, mealTimes: ['午餐', '晚餐'] },
        { id: 'tku_7', name: '水源街招牌鍋貼10顆＋無糖豆漿', zone: '水源街', cuisine: '麵食小吃', price: 85, calories: 760, stars: 2, mealTimes: ['早餐', '午餐', '晚餐', '宵夜'] },
        { id: 'tku_8', name: '水源街炙燒鮭魚酪梨波奇碗', zone: '水源街', cuisine: '健康餐盒', price: 165, calories: 510, stars: 5, mealTimes: ['午餐', '晚餐'] },

        // 北新路（步行 8 分）
        { id: 'tku_9', name: '北新路韓式泡菜豆腐鍋 (附白飯)', zone: '北新路', cuisine: '韓式/鍋物', price: 145, calories: 660, stars: 4, mealTimes: ['午餐', '晚餐'] },
        { id: 'tku_10', name: '北新路現燙滷味 (高麗菜＋雞胸＋王子麵)', zone: '北新路', cuisine: '麵食小吃', price: 110, calories: 590, stars: 4, mealTimes: ['晚餐', '宵夜'] },
        { id: 'tku_11', name: '北新路手工蛋餅＋蘿蔔糕＋鮮奶茶', zone: '北新路', cuisine: '早午餐輕食', price: 80, calories: 540, stars: 3, mealTimes: ['早餐'] },
        { id: 'tku_12', name: '北新路鹽烤鯖魚雙菜健康便當', zone: '北新路', cuisine: '健康餐盒', price: 135, calories: 550, stars: 5, mealTimes: ['午餐', '晚餐'] },
        { id: 'tku_13', name: '北新路深夜永和豆漿燒餅油條蛋', zone: '北新路', cuisine: '早午餐輕食', price: 75, calories: 620, stars: 2, mealTimes: ['早餐', '宵夜'] },

        // 大田寮/英專路（騎車/步行 12 分）
        { id: 'tku_14', name: '大田寮麻醬乾麵＋餛飩青菜湯', zone: '大田寮/英專路', cuisine: '麵食小吃', price: 95, calories: 630, stars: 3, mealTimes: ['午餐', '晚餐', '宵夜'] },
        { id: 'tku_15', name: '英專路夜市鹽水雞 (雞胸＋三樣時蔬)', zone: '大田寮/英專路', cuisine: '健康餐盒', price: 115, calories: 390, stars: 5, mealTimes: ['晚餐', '宵夜'] },
        { id: 'tku_16', name: '英專路炙燒鮭魚親子丼飯', zone: '大田寮/英專路', cuisine: '日式料理', price: 185, calories: 690, stars: 4, mealTimes: ['午餐', '晚餐'] },
        { id: 'tku_17', name: '大田寮古早味滷肉飯＋燙青菜＋貢丸湯', zone: '大田寮/英專路', cuisine: '便當飯類', price: 90, calories: 680, stars: 3, mealTimes: ['午餐', '晚餐', '宵夜'] },
        { id: 'tku_18', name: '英專路炭烤雞腿排生菜潛艇堡', zone: '大田寮/英專路', cuisine: '早午餐輕食', price: 110, calories: 470, stars: 4, mealTimes: ['早餐', '午餐', '晚餐'] }
    ];

    /**
     * 產生近 7 日 18 筆示範用餐紀錄（依時間由新到舊排列，數值與預設名單完全一致）
     */
    function buildDemoHistory(getDateStrOffset) {
        return [
            // 今天（已花 $210、剩餘 $90，可立即體驗預算警戒與智慧加權）
            { id: 'd_2', date: getDateStrOffset(0), time: '12:20', mealTime: '午餐', name: '大學城舒肥雞胸藜麥健康盒', zone: '大學城', cuisine: '健康餐盒', price: 130, calories: 480, stars: 5 },
            { id: 'd_1', date: getDateStrOffset(0), time: '08:30', mealTime: '早餐', name: '北新路手工蛋餅＋蘿蔔糕＋鮮奶茶', zone: '北新路', cuisine: '早午餐輕食', price: 80, calories: 540, stars: 3 },

            // 昨天（熱量超標日 2230 kcal，展示圖表珊瑚紅警示）
            { id: 'd_5', date: getDateStrOffset(-1), time: '19:10', mealTime: '晚餐', name: '水源街雙拼燒臘飯 (油雞＋叉燒)', zone: '水源街', cuisine: '便當飯類', price: 120, calories: 810, stars: 3 },
            { id: 'd_4', date: getDateStrOffset(-1), time: '12:40', mealTime: '午餐', name: '大學城日式唐揚雞咖哩飯', zone: '大學城', cuisine: '日式料理', price: 135, calories: 860, stars: 3 },
            { id: 'd_3', date: getDateStrOffset(-1), time: '09:00', mealTime: '早餐', name: '大學城花生厚片＋里肌蛋吐司套餐', zone: '大學城', cuisine: '早午餐輕食', price: 85, calories: 560, stars: 3 },

            // 前 2 天（熱量達標 1800 kcal）
            { id: 'd_8', date: getDateStrOffset(-2), time: '22:30', mealTime: '宵夜', name: '英專路夜市鹽水雞 (雞胸＋三樣時蔬)', zone: '大田寮/英專路', cuisine: '健康餐盒', price: 115, calories: 390, stars: 5 },
            { id: 'd_7', date: getDateStrOffset(-2), time: '18:50', mealTime: '晚餐', name: '北新路韓式泡菜豆腐鍋 (附白飯)', zone: '北新路', cuisine: '韓式/鍋物', price: 145, calories: 660, stars: 4 },
            { id: 'd_6', date: getDateStrOffset(-2), time: '12:15', mealTime: '午餐', name: '水源街紅燒半筋半肉牛肉麵', zone: '水源街', cuisine: '麵食小吃', price: 150, calories: 750, stars: 4 },

            // 前 3 天（熱量達標 1940 kcal，依時間順序排列）
            { id: 'd_10', date: getDateStrOffset(-3), time: '19:00', mealTime: '晚餐', name: '大田寮麻醬乾麵＋餛飩青菜湯', zone: '大田寮/英專路', cuisine: '麵食小吃', price: 95, calories: 630, stars: 3 },
            { id: 'd_9', date: getDateStrOffset(-3), time: '12:30', mealTime: '午餐', name: '北新路鹽烤鯖魚雙菜健康便當', zone: '北新路', cuisine: '健康餐盒', price: 135, calories: 550, stars: 5 },
            { id: 'd_11', date: getDateStrOffset(-3), time: '08:45', mealTime: '早餐', name: '水源街招牌鍋貼10顆＋無糖豆漿', zone: '水源街', cuisine: '麵食小吃', price: 85, calories: 760, stars: 2 },

            // 前 4 天（熱量超標日 2150 kcal）
            { id: 'd_14', date: getDateStrOffset(-4), time: '23:00', mealTime: '宵夜', name: '北新路深夜永和豆漿燒餅油條蛋', zone: '北新路', cuisine: '早午餐輕食', price: 75, calories: 620, stars: 2 },
            { id: 'd_13', date: getDateStrOffset(-4), time: '18:30', mealTime: '晚餐', name: '英專路炙燒鮭魚親子丼飯', zone: '大田寮/英專路', cuisine: '日式料理', price: 185, calories: 690, stars: 4 },
            { id: 'd_12', date: getDateStrOffset(-4), time: '12:10', mealTime: '午餐', name: '大學城招牌炸雞腿便當', zone: '大學城', cuisine: '便當飯類', price: 115, calories: 840, stars: 3 },

            // 前 5 天 & 前 6 天
            { id: 'd_16', date: getDateStrOffset(-5), time: '19:20', mealTime: '晚餐', name: '大田寮古早味滷肉飯＋燙青菜＋貢丸湯', zone: '大田寮/英專路', cuisine: '便當飯類', price: 90, calories: 680, stars: 3 },
            { id: 'd_15', date: getDateStrOffset(-5), time: '12:50', mealTime: '午餐', name: '水源街炙燒鮭魚酪梨波奇碗', zone: '水源街', cuisine: '健康餐盒', price: 165, calories: 510, stars: 5 },
            { id: 'd_18', date: getDateStrOffset(-6), time: '18:40', mealTime: '晚餐', name: '北新路現燙滷味 (高麗菜＋雞胸＋王子麵)', zone: '北新路', cuisine: '麵食小吃', price: 110, calories: 590, stars: 4 },
            { id: 'd_17', date: getDateStrOffset(-6), time: '12:15', mealTime: '午餐', name: '英專路炭烤雞腿排生菜潛艇堡', zone: '大田寮/英專路', cuisine: '早午餐輕食', price: 110, calories: 470, stars: 4 }
        ];
    }

    return {
        STORAGE_KEYS,
        ZONES,
        CUISINES,
        MEAL_TIMES,
        DEFAULT_MENU,
        buildDemoHistory
    };
});

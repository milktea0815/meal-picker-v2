/**
 * 核心決策與資料驗證引擎（純函式模組，無 DOM 依賴，可直接進行單元測試）
 * 同時支援瀏覽器全域 (window.MealPickerEngine) 與 Node.js 測試環境 (module.exports)
 */
(function (root, factory) {
    if (typeof module !== 'undefined' && module.exports) {
        const dataModule = require('./data.js');
        module.exports = factory(dataModule);
    } else {
        root.MealPickerEngine = factory(root.MealPickerData);
    }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (Data) {
    'use strict';

    const VALID_MEAL_TIMES = new Set((Data && Data.MEAL_TIMES ? Data.MEAL_TIMES : []).map(m => m.value));
    const ALL_MEAL_TIMES = ['早餐', '午餐', '晚餐', '宵夜'];

    /**
     * HTML 字元跳脫，徹底防止 Stored / DOM XSS 注入攻擊
     */
    function escapeHTML(value) {
        return String(value ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    /**
     * 取得相對 baseDate 偏移 daysOffset 天的本地日期字串 (YYYY-MM-DD)
     */
    function getDateStrOffset(daysOffset = 0, baseDate = new Date()) {
        const d = new Date(baseDate.getTime());
        d.setDate(d.getDate() + daysOffset);
        const y = d.getFullYear();
        const m = String(d.getMonth() + 1).padStart(2, '0');
        const day = String(d.getDate()).padStart(2, '0');
        return `${y}-${m}-${day}`;
    }

    /**
     * 取得本地時間字串 (HH:MM)
     */
    function getCurrentTimeStr(baseDate = new Date()) {
        const hh = String(baseDate.getHours()).padStart(2, '0');
        const mm = String(baseDate.getMinutes()).padStart(2, '0');
        return `${hh}:${mm}`;
    }

    /**
     * 依據當前小時自動判斷適合的預設用餐時段
     */
    function detectMealTimeByHour(hour = new Date().getHours()) {
        if (hour >= 5 && hour < 11) return '早餐';
        if (hour >= 11 && hour < 16) return '午餐';
        if (hour >= 16 && hour < 21) return '晚餐';
        return '宵夜';
    }

    /**
     * 將 1~5 數值轉換為星號字串
     */
    function renderStars(count) {
        const n = Math.max(1, Math.min(5, Math.round(Number(count) || 3)));
        return '★'.repeat(n) + '☆'.repeat(5 - n);
    }

    /**
     * 依日期與時間由新到舊排序用餐歷史紀錄
     */
    function sortHistoryDesc(records) {
        if (!Array.isArray(records)) return [];
        return [...records].sort((a, b) => {
            const keyA = `${a.date || '0000-00-00'} ${a.time || '00:00'}`;
            const keyB = `${b.date || '0000-00-00'} ${b.time || '00:00'}`;
            if (keyA !== keyB) return keyB.localeCompare(keyA);
            return String(b.id || '').localeCompare(String(a.id || ''));
        });
    }

    /**
     * 清理與驗證單筆口袋名單資料（舊資料升級相容 + 匯入防護）
     */
    function sanitizeMenuItem(raw, fallbackIndex = 0) {
        if (!raw || typeof raw !== 'object') return null;
        const name = String(raw.name || '').trim().slice(0, 80);
        if (!name) return null;

        const price = Math.round(Number(raw.price));
        const calories = Math.round(Number(raw.calories));
        if (!Number.isFinite(price) || price < 1 || price > 10000) return null;
        if (!Number.isFinite(calories) || calories < 1 || calories > 10000) return null;

        const stars = Math.max(1, Math.min(5, Math.round(Number(raw.stars) || 3)));
        const zone = String(raw.zone || '大學城').trim().slice(0, 30) || '大學城';

        // 向下相容舊版將韓式泡菜鍋歸為日式料理的預設項目
        let cuisine = String(raw.cuisine || '便當飯類').trim().slice(0, 30) || '便當飯類';
        if (raw.id === 'tku_9' && cuisine === '日式料理' && name.includes('韓式')) {
            cuisine = '韓式/鍋物';
        }

        let mealTimes = Array.isArray(raw.mealTimes)
            ? raw.mealTimes.filter(t => VALID_MEAL_TIMES.has(t) || ALL_MEAL_TIMES.includes(t))
            : [];
        if (mealTimes.length === 0) {
            mealTimes = [...ALL_MEAL_TIMES];
        } else {
            mealTimes = [...new Set(mealTimes)];
        }

        const safeId = String(raw.id || `item_${Date.now()}_${fallbackIndex}`).replace(/[^a-zA-Z0-9_-]/g, '_');

        return {
            id: safeId,
            name,
            zone,
            cuisine,
            price,
            calories,
            stars,
            mealTimes
        };
    }

    /**
     * 清理與驗證單筆用餐歷史紀錄
     */
    function sanitizeHistoryRecord(raw, fallbackIndex = 0) {
        if (!raw || typeof raw !== 'object') return null;
        const name = String(raw.name || '').trim().slice(0, 80);
        if (!name) return null;

        const price = Math.round(Number(raw.price));
        const calories = Math.round(Number(raw.calories));
        if (!Number.isFinite(price) || price < 0 || price > 20000) return null;
        if (!Number.isFinite(calories) || calories < 0 || calories > 20000) return null;

        const rawDate = String(raw.date || '').trim();
        const date = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : getDateStrOffset(0);

        const rawTime = String(raw.time || '').trim();
        const time = /^\d{2}:\d{2}$/.test(rawTime) ? rawTime : '12:00';

        const mealTime = ALL_MEAL_TIMES.includes(raw.mealTime) ? raw.mealTime : '午餐';
        const zone = String(raw.zone || '其他').trim().slice(0, 30) || '其他';
        const cuisine = String(raw.cuisine || '超商/其他').trim().slice(0, 30) || '超商/其他';
        const stars = Math.max(1, Math.min(5, Math.round(Number(raw.stars) || 3)));
        const safeId = String(raw.id || `rec_${Date.now()}_${fallbackIndex}`).replace(/[^a-zA-Z0-9_-]/g, '_');

        return {
            id: safeId,
            date,
            time,
            mealTime,
            name,
            zone,
            cuisine,
            price,
            calories,
            stars
        };
    }

    /**
     * 驗證匯入的 JSON 備份結構並回傳清理後的完整狀態
     */
    function validateBackupPayload(payload) {
        if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
            return { ok: false, error: '備份檔案格式不正確（非有效的 JSON 物件）' };
        }

        if (!Array.isArray(payload.menu) && !Array.isArray(payload.history)) {
            return { ok: false, error: '備份檔案缺少 menu 或 history 欄位' };
        }

        const cleanMenu = Array.isArray(payload.menu)
            ? payload.menu.map((item, idx) => sanitizeMenuItem(item, idx)).filter(Boolean)
            : [];

        const cleanHistory = Array.isArray(payload.history)
            ? sortHistoryDesc(payload.history.map((rec, idx) => sanitizeHistoryRecord(rec, idx)).filter(Boolean))
            : [];

        if (Array.isArray(payload.menu) && payload.menu.length > 0 && cleanMenu.length === 0) {
            return { ok: false, error: '口袋名單資料欄位格式異常，無法還原' };
        }

        const rawSettings = payload.settings && typeof payload.settings === 'object' ? payload.settings : {};
        const dailyBudget = Math.max(50, Math.min(10000, Math.round(Number(rawSettings.dailyBudget) || 300)));
        const dailyCalTarget = Math.max(500, Math.min(10000, Math.round(Number(rawSettings.dailyCalTarget) || 2000)));

        return {
            ok: true,
            data: {
                menu: cleanMenu,
                history: cleanHistory,
                settings: { dailyBudget, dailyCalTarget }
            }
        };
    }

    /**
     * 計算今日與近 7 日核心指標統計
     */
    function getSummaryStats({ history, dailyBudget, dailyCalTarget, baseDate = new Date() }) {
        const sortedHistory = sortHistoryDesc(history);
        const todayStr = getDateStrOffset(0, baseDate);
        const todayRecords = sortedHistory.filter(r => r.date === todayStr);

        const todaySpent = todayRecords.reduce((sum, r) => sum + Number(r.price || 0), 0);
        const todayCal = todayRecords.reduce((sum, r) => sum + Number(r.calories || 0), 0);

        const last7Set = new Set();
        for (let i = 0; i < 7; i++) {
            last7Set.add(getDateStrOffset(-i, baseDate));
        }
        const weekRecords = sortedHistory.filter(r => last7Set.has(r.date));
        const weekSpent = weekRecords.reduce((sum, r) => sum + Number(r.price || 0), 0);

        // 依時間排序後的最近 10 筆用餐計算營養均衡分數 (0~100)
        const recentMeals = sortedHistory.slice(0, 10);
        let nutritionScore = null;
        if (recentMeals.length > 0) {
            const avgStars = recentMeals.reduce((sum, r) => sum + (Number(r.stars) || 3), 0) / recentMeals.length;
            nutritionScore = Math.round((avgStars / 5) * 100);
        }

        return {
            todayStr,
            todayRecords,
            todaySpent,
            todayCal,
            remainBudget: dailyBudget - todaySpent,
            remainCal: dailyCalTarget - todayCal,
            weekRecords,
            weekSpent,
            nutritionScore,
            sortedHistory
        };
    }

    /**
     * 篩選符合商圈、餐期、單餐預算上限的候選餐點
     */
    function getEligibleMeals({ menu, filterZone, filterMealTime, filterMaxPrice }) {
        if (!Array.isArray(menu)) return [];
        return menu.filter(item => {
            const matchZone = filterZone === '全部區域' || item.zone === filterZone;
            const matchPrice = Number(item.price) <= Number(filterMaxPrice);
            const times = Array.isArray(item.mealTimes) && item.mealTimes.length > 0
                ? item.mealTimes
                : ALL_MEAL_TIMES;
            const matchTime = times.includes(filterMealTime);
            return matchZone && matchPrice && matchTime;
        });
    }

    /**
     * 升級版智慧平衡加權抽餐演算法
     * - 支援「換一家重抽」排除上一筆剛被拒絕的餐點 (excludeMealId)
     * - 自動排除最近 2 餐重複店家
     * - 真實考量剩餘預算：超支時大幅降權並在推薦理由誠實預警；預算已滿時優先加權百元內平價高 CP 值餐點
     * - 近期營養均衡偏低 (<68分) 時自動強化高蔬果蛋白餐點權重
     */
    function pickMealWithSmartAlgorithm({
        candidates,
        history,
        stats,
        smartWeightEnabled = true,
        filterMealTime = '午餐',
        excludeMealId = null,
        rng = Math.random
    }) {
        if (!Array.isArray(candidates) || candidates.length === 0) {
            return null;
        }

        // 1. 若為「換一家重抽」且候選數 > 1，先排除剛剛抽到的同一家
        let workingCandidates = candidates;
        if (excludeMealId && workingCandidates.length > 1) {
            const withoutCurrent = workingCandidates.filter(m => m.id !== excludeMealId);
            if (withoutCurrent.length > 0) {
                workingCandidates = withoutCurrent;
            }
        }

        // 2. 智慧模式下排除最近 2 餐剛吃過的餐點名稱（若排除後仍有候選）
        const sortedHistory = stats && stats.sortedHistory ? stats.sortedHistory : sortHistoryDesc(history);
        const recentTwoNames = new Set();
        for (const rec of sortedHistory) {
            if (rec && rec.name) recentTwoNames.add(rec.name);
            if (recentTwoNames.size >= 2) break;
        }

        let pool = workingCandidates;
        let excludedRecent = false;
        if (smartWeightEnabled && recentTwoNames.size > 0) {
            const nonRecentPool = workingCandidates.filter(m => !recentTwoNames.has(m.name));
            if (nonRecentPool.length > 0) {
                pool = nonRecentPool;
                excludedRecent = nonRecentPool.length < workingCandidates.length;
            }
        }

        const remainBudget = stats ? stats.remainBudget : 300;
        const remainCal = stats ? stats.remainCal : 2000;
        const needNutritionBoost = stats && stats.nutritionScore !== null && stats.nutritionScore < 68;

        // 3. 計算每道候選餐點的動態權重
        const weightedPool = pool.map(meal => {
            let weight = 12; // 基礎權重

            if (smartWeightEnabled) {
                const price = Number(meal.price);
                const cal = Number(meal.calories);
                const stars = Math.max(1, Math.min(5, Number(meal.stars) || 3));

                // (A) 預算權重
                if (remainBudget > 0) {
                    if (price <= remainBudget) {
                        const headroomBonus = Math.min(8, Math.round((remainBudget - price) / 20));
                        weight += 24 + headroomBonus;
                    } else {
                        // 超出今日剩餘預算則顯著降權
                        weight -= 8;
                    }
                } else {
                    // 今日預算已透支或歸零：價格越親民加權越高（真正挑選高 CP 值銅板餐）
                    const economyBonus = Math.max(0, Math.round((200 - price) / 5));
                    weight += economyBonus;
                }

                // (B) 熱量權重
                if (remainCal > 0) {
                    if (cal <= remainCal) {
                        weight += 16;
                    }
                    if (remainCal <= 550 && cal <= 520) {
                        weight += 10; // 剩餘熱量不多時額外鼓勵輕食
                    }
                } else {
                    // 今日熱量已達上限：優先加權低卡餐點
                    const lightBonus = Math.max(0, Math.round((850 - cal) / 25));
                    weight += lightBonus;
                }

                // (C) 營養均衡星等加權
                const starMultiplier = needNutritionBoost ? 7 : 4;
                weight += stars * starMultiplier;
            }

            return { meal, weight: Math.max(2, weight) };
        });

        // 4. 輪盤法抽籤
        const totalWeight = weightedPool.reduce((sum, item) => sum + item.weight, 0);
        let rand = rng() * totalWeight;
        let chosen = weightedPool[0].meal;
        for (const entry of weightedPool) {
            rand -= entry.weight;
            if (rand <= 0) {
                chosen = entry.meal;
                break;
            }
        }

        // 5. 產生誠實且具決策價值的推薦理由與提示色調
        let reason = '';
        let tone = 'good'; // 'good' | 'warn'

        if (!smartWeightEnabled) {
            reason = `純隨機抽取：位於${chosen.zone}，適合${filterMealTime}享用！`;
        } else if (remainBudget <= 0) {
            tone = 'warn';
            if (chosen.price <= 110) {
                reason = `今日預算已達上限，已優先為您挑選平價省荷包選擇（$${chosen.price}）！`;
            } else {
                reason = `今日預算已滿，此餐將再增加 $${chosen.price} 支出，想省錢可調低左側單餐上限`;
            }
        } else if (chosen.price > remainBudget) {
            tone = 'warn';
            const overBy = chosen.price - remainBudget;
            reason = `此餐將超出今日剩餘預算 $${overBy}；若想嚴格控管可點左側「套用剩餘 $${remainBudget}」`;
        } else {
            const positives = [];
            positives.push(`符合剩餘預算（餐後還剩 $${remainBudget - chosen.price}）`);
            if (chosen.stars >= 4) {
                positives.push(needNutritionBoost ? '高纖高蛋白可拉升近期均衡度' : '蛋白質與蔬果均衡度高');
            }
            if (remainCal > 0 && chosen.calories <= remainCal) {
                positives.push('熱量落在今日安全額度內');
            }
            if (excludedRecent) {
                positives.push('已避開近兩餐重複店家');
            }
            reason = `${positives.slice(0, 2).join('，且')}！`;
        }

        return {
            meal: chosen,
            reason,
            tone
        };
    }

    /**
     * 產生淡江大學周邊店家 Google Maps 快速搜尋連結
     */
    function buildGoogleMapsUrl(meal) {
        const query = `淡江大學 ${meal.zone || ''} ${meal.name || ''}`.trim();
        return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
    }

    return {
        escapeHTML,
        getDateStrOffset,
        getCurrentTimeStr,
        detectMealTimeByHour,
        renderStars,
        sortHistoryDesc,
        sanitizeMenuItem,
        sanitizeHistoryRecord,
        validateBackupPayload,
        getSummaryStats,
        getEligibleMeals,
        pickMealWithSmartAlgorithm,
        buildGoogleMapsUrl
    };
});

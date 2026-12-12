/**
 * 前端狀態管理、安全 DOM 渲染與使用者互動控制器
 */
(function () {
    'use strict';

    const Data = window.MealPickerData;
    const Engine = window.MealPickerEngine;
    const Charts = window.MealPickerCharts;

    const { STORAGE_KEYS, DEFAULT_MENU, buildDemoHistory } = Data;
    const {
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
    } = Engine;

    // 應用程式核心狀態
    const state = {
        menu: [],
        history: [],
        dailyBudget: 300,
        dailyCalTarget: 2000,
        filterZone: '全部區域',
        filterMealTime: detectMealTimeByHour(),
        filterMaxPrice: 180,
        smartWeightEnabled: true,
        currentDrawnMeal: null,
        currentDrawnReason: '',
        currentDrawnTone: 'good',
        isDrawing: false,
        pieMode: 'cuisine', // 'cuisine' | 'zone'
        // 口袋名單搜尋篩選狀態
        menuSearchKeyword: '',
        menuSearchZone: '全部區域',
        menuSearchCuisine: '全部類別'
    };

    let resetConfirmTimer = null;

    /**
     * 安全 Toast 通知（使用 textContent 避免 HTML 注入，並具備 aria-live 無障礙通知）
     */
    function showToast(message, type = 'success') {
        const container = document.getElementById('toast-container');
        if (!container) return;

        const toast = document.createElement('div');
        const icons = { success: '✅', warning: '⚠️', danger: '🚨' };
        const modifier = type === 'warning' ? 'toast--warning' : type === 'danger' ? 'toast--danger' : 'toast--success';

        toast.className = `toast ${modifier}`;
        const iconSpan = document.createElement('span');
        iconSpan.setAttribute('aria-hidden', 'true');
        iconSpan.textContent = icons[type] || '✅';

        const msgSpan = document.createElement('span');
        msgSpan.textContent = message;

        toast.appendChild(iconSpan);
        toast.appendChild(msgSpan);
        container.appendChild(toast);

        requestAnimationFrame(() => {
            toast.classList.add('is-visible');
        });

        setTimeout(() => {
            toast.classList.remove('is-visible');
            setTimeout(() => toast.remove(), 260);
        }, 3200);
    }

    /**
     * localStorage 載入與清理驗證
     */
    function loadFromStorage() {
        try {
            const rawMenu = localStorage.getItem(STORAGE_KEYS.MENU);
            const rawHistory = localStorage.getItem(STORAGE_KEYS.HISTORY);
            const rawSettings = localStorage.getItem(STORAGE_KEYS.SETTINGS);

            if (rawMenu) {
                const parsedMenu = JSON.parse(rawMenu);
                const cleaned = Array.isArray(parsedMenu)
                    ? parsedMenu.map((m, i) => sanitizeMenuItem(m, i)).filter(Boolean)
                    : [];
                state.menu = cleaned;
            } else {
                state.menu = DEFAULT_MENU.map((m, i) => sanitizeMenuItem(m, i));
            }

            if (rawHistory) {
                const parsedHistory = JSON.parse(rawHistory);
                const cleanedHistory = Array.isArray(parsedHistory)
                    ? parsedHistory.map((r, i) => sanitizeHistoryRecord(r, i)).filter(Boolean)
                    : [];
                state.history = sortHistoryDesc(cleanedHistory);
            } else {
                state.history = [];
            }

            if (rawSettings) {
                const parsed = JSON.parse(rawSettings);
                state.dailyBudget = Math.max(50, Math.min(10000, Math.round(Number(parsed.dailyBudget) || 300)));
                state.dailyCalTarget = Math.max(500, Math.min(10000, Math.round(Number(parsed.dailyCalTarget) || 2000)));
            }
        } catch (err) {
            console.error('載入 localStorage 失敗，已退回預設資料：', err);
            state.menu = DEFAULT_MENU.map((m, i) => sanitizeMenuItem(m, i));
            state.history = [];
        }

        const budgetInput = document.getElementById('daily-budget-input');
        const calInput = document.getElementById('daily-cal-input');
        if (budgetInput) budgetInput.value = state.dailyBudget;
        if (calInput) calInput.value = state.dailyCalTarget;
    }

    function saveToStorage() {
        try {
            localStorage.setItem(STORAGE_KEYS.MENU, JSON.stringify(state.menu));
            localStorage.setItem(STORAGE_KEYS.HISTORY, JSON.stringify(state.history));
            localStorage.setItem(STORAGE_KEYS.SETTINGS, JSON.stringify({
                dailyBudget: state.dailyBudget,
                dailyCalTarget: state.dailyCalTarget
            }));
        } catch (err) {
            console.error('儲存 localStorage 失敗：', err);
            showToast('瀏覽器儲存空間不足或受限，變更可能無法永久保留', 'warning');
        }
    }

    /**
     * 動態調整單餐預算滑桿上限（避免新增超過 $300 的自訂餐廳後永遠抽不到）
     */
    function syncPriceSliderBounds() {
        const slider = document.getElementById('filter-price-slider');
        if (!slider) return;

        const maxMenuPrice = state.menu.reduce((max, item) => Math.max(max, Number(item.price) || 0), 0);
        const dynamicMax = Math.max(300, Math.ceil(maxMenuPrice / 50) * 50);
        slider.max = String(dynamicMax);

        if (state.filterMaxPrice > dynamicMax) {
            state.filterMaxPrice = dynamicMax;
        }
        slider.value = String(state.filterMaxPrice);

        const midVal = Math.round((50 + dynamicMax) / 2);
        const midTick = document.getElementById('slider-mid-tick');
        const maxTick = document.getElementById('slider-max-tick');
        if (midTick) midTick.textContent = `$${midVal}`;
        if (maxTick) maxTick.textContent = `$${dynamicMax} (豪華)`;
        document.getElementById('filter-price-label').textContent = `NT$ ${state.filterMaxPrice}`;
    }

    /**
     * 更新頂部 4 張即時狀態 KPI 卡片與「套用今日剩餘預算」快捷鈕
     */
    function updateDashboardUI(stats) {
        document.getElementById('kpi-budget-target-display').textContent = `$${state.dailyBudget.toLocaleString()}`;
        document.getElementById('kpi-cal-target-display').textContent = state.dailyCalTarget.toLocaleString();

        // 同步抽餐區「套用剩餘預算」快捷按鈕文字
        const quickBudgetBtn = document.getElementById('btn-sync-remain-budget');
        if (quickBudgetBtn) {
            if (stats.remainBudget > 0) {
                quickBudgetBtn.textContent = `⚡ 套用剩餘 $${stats.remainBudget}`;
                quickBudgetBtn.title = `將單餐預算上限設為今日剩餘預算 NT$ ${stats.remainBudget}`;
            } else {
                quickBudgetBtn.textContent = '⚡ 切換銅板省錢 ($100)';
                quickBudgetBtn.title = '今日預算已滿，一鍵切換至 NT$ 100 內平價篩選';
            }
        }

        // --- 卡片 1：今日花費 ---
        document.getElementById('kpi-today-spent').textContent = stats.todaySpent.toLocaleString();
        const budgetPct = state.dailyBudget > 0 ? Math.round((stats.todaySpent / state.dailyBudget) * 100) : 0;
        const budgetBarWidth = Math.min(100, Math.max(0, budgetPct));
        const budgetBar = document.getElementById('kpi-budget-bar');
        const budgetPctEl = document.getElementById('kpi-budget-pct');
        const budgetRemainEl = document.getElementById('kpi-budget-remain');

        budgetBar.style.width = `${budgetBarWidth}%`;
        budgetPctEl.textContent = `${budgetPct}%`;

        if (budgetPct > 100) {
            budgetBar.className = 'progress-fill fill-danger';
            budgetPctEl.className = 'text-danger';
            budgetRemainEl.className = 'text-danger';
            budgetRemainEl.textContent = `超支 $${Math.abs(stats.remainBudget).toLocaleString()}`;
        } else if (budgetPct >= 70) {
            budgetBar.className = 'progress-fill fill-warn';
            budgetPctEl.className = 'text-warn';
            budgetRemainEl.className = 'text-warn';
            budgetRemainEl.textContent = `剩餘 $${stats.remainBudget.toLocaleString()} (警戒)`;
        } else {
            budgetBar.className = 'progress-fill fill-safe';
            budgetPctEl.className = 'text-safe';
            budgetRemainEl.className = 'text-muted';
            budgetRemainEl.textContent = `剩餘 $${stats.remainBudget.toLocaleString()}`;
        }

        // --- 卡片 2：今日熱量 ---
        document.getElementById('kpi-today-cal').textContent = stats.todayCal.toLocaleString();
        const calPct = state.dailyCalTarget > 0 ? Math.round((stats.todayCal / state.dailyCalTarget) * 100) : 0;
        const calBarWidth = Math.min(100, Math.max(0, calPct));
        const calBar = document.getElementById('kpi-cal-bar');
        const calPctEl = document.getElementById('kpi-cal-pct');
        const calRemainEl = document.getElementById('kpi-cal-remain');

        calBar.style.width = `${calBarWidth}%`;
        calPctEl.textContent = `${calPct}%`;

        if (calPct > 100) {
            calBar.className = 'progress-fill fill-danger';
            calPctEl.className = 'text-danger';
            calRemainEl.className = 'text-danger';
            calRemainEl.textContent = `超標 ${Math.abs(stats.remainCal).toLocaleString()} kcal`;
        } else if (calPct >= 85) {
            calBar.className = 'progress-fill fill-warn';
            calPctEl.className = 'text-warn';
            calRemainEl.className = 'text-warn';
            calRemainEl.textContent = `剩餘 ${stats.remainCal.toLocaleString()} kcal`;
        } else {
            calBar.className = 'progress-fill fill-safe';
            calPctEl.className = 'text-safe';
            calRemainEl.className = 'text-muted';
            calRemainEl.textContent = `剩餘 ${stats.remainCal.toLocaleString()} kcal`;
        }

        // --- 卡片 3：本週累計花費 ---
        document.getElementById('kpi-week-spent').textContent = stats.weekSpent.toLocaleString();
        const weekCount = stats.weekRecords.length;
        const weekAvg = weekCount > 0 ? Math.round(stats.weekSpent / weekCount) : 0;
        document.getElementById('kpi-week-meals').textContent = `近 7 日共 ${weekCount} 餐`;
        document.getElementById('kpi-week-avg').textContent = `均價 $${weekAvg}/餐`;

        // --- 卡片 4：近期營養均衡指數 ---
        const scoreEl = document.getElementById('kpi-nutrition-score');
        const badgeEl = document.getElementById('kpi-nutrition-badge');
        if (stats.nutritionScore === null) {
            scoreEl.textContent = '--';
            scoreEl.className = 'kpi-value text-muted';
            badgeEl.textContent = '尚無紀錄';
            badgeEl.className = 'badge badge-neutral';
        } else {
            scoreEl.textContent = `${stats.nutritionScore} 分`;
            if (stats.nutritionScore >= 80) {
                scoreEl.className = 'kpi-value text-safe';
                badgeEl.textContent = '🌟 飲食極佳';
                badgeEl.className = 'badge badge-emerald';
            } else if (stats.nutritionScore >= 60) {
                scoreEl.className = 'kpi-value text-warn';
                badgeEl.textContent = '👍 尚可維持';
                badgeEl.className = 'badge badge-amber';
            } else {
                scoreEl.className = 'kpi-value text-danger';
                badgeEl.textContent = '🥦 建議多吃蔬果';
                badgeEl.className = 'badge badge-rose';
            }
        }
    }

    /**
     * 更新餐期按鈕選取狀態與符合條件店家數
     */
    function syncMealTimeButtonsUI() {
        document.querySelectorAll('.mealtime-btn').forEach(btn => {
            const isSelected = btn.dataset.time === state.filterMealTime;
            btn.classList.toggle('active', isSelected);
            btn.setAttribute('aria-pressed', String(isSelected));
        });
    }

    function updateEligibleCountUI() {
        const list = getEligibleMeals({
            menu: state.menu,
            filterZone: state.filterZone,
            filterMealTime: state.filterMealTime,
            filterMaxPrice: state.filterMaxPrice
        });
        const badge = document.getElementById('eligible-count-badge');
        badge.textContent = `${list.length} 家符合`;
        badge.className = list.length === 0 ? 'badge badge-rose' : 'badge badge-orange';
    }

    /**
     * 渲染抽卡結果舞台
     */
    function renderDrawnMealCard(meal, reasonText, tone = 'good', isAnimating = false) {
        document.getElementById('draw-idle-view').classList.add('hidden');
        document.getElementById('draw-result-view').classList.remove('hidden');

        document.getElementById('card-zone-badge').textContent = `📍 ${meal.zone}`;
        document.getElementById('card-cuisine-badge').textContent = `🍽️ ${meal.cuisine}`;
        document.getElementById('card-meal-name').textContent = meal.name;
        document.getElementById('card-meal-price').textContent = meal.price;
        document.getElementById('card-meal-cal').textContent = meal.calories;
        document.getElementById('card-meal-stars').textContent = renderStars(meal.stars);

        const mapsLink = document.getElementById('card-maps-link');
        if (mapsLink) {
            mapsLink.href = buildGoogleMapsUrl(meal);
        }

        const reasonBox = document.getElementById('card-reason-box');
        const reasonIcon = document.getElementById('card-reason-icon');
        const reasonTextEl = document.getElementById('card-reason-text');
        const actionBtns = document.getElementById('card-action-buttons');

        if (isAnimating) {
            reasonIcon.textContent = '⏳';
            reasonTextEl.textContent = '演算法正在比對剩餘預算、熱量與營養權重...';
            reasonBox.className = 'reason-banner reason-banner--warn';
            actionBtns.classList.add('invisible');
            if (mapsLink) mapsLink.classList.add('invisible');
        } else {
            const isWarn = tone === 'warn';
            reasonIcon.textContent = isWarn ? '⚠️' : '💡';
            reasonTextEl.textContent = reasonText;
            reasonBox.className = `reason-banner ${isWarn ? 'reason-banner--warn' : 'reason-banner--good'}`;
            actionBtns.classList.remove('invisible');
            if (mapsLink) mapsLink.classList.remove('invisible');
        }
    }

    /**
     * 啟動智慧抽餐（支援重抽排除上一家 + prefers-reduced-motion 無障礙減敏）
     */
    function startSmartDraw({ isRedraw = false } = {}) {
        if (state.isDrawing) return;

        const candidates = getEligibleMeals({
            menu: state.menu,
            filterZone: state.filterZone,
            filterMealTime: state.filterMealTime,
            filterMaxPrice: state.filterMaxPrice
        });

        if (candidates.length === 0) {
            showToast('沒有符合目前商圈、餐期或預算的店家，請放寬篩選條件！', 'warning');
            return;
        }

        if (isRedraw && candidates.length === 1) {
            showToast('目前篩選條件下只有這 1 家符合，放寬預算或區域可抽其他店家！', 'warning');
        }

        const excludeMealId = isRedraw && state.currentDrawnMeal ? state.currentDrawnMeal.id : null;
        const stats = getSummaryStats({
            history: state.history,
            dailyBudget: state.dailyBudget,
            dailyCalTarget: state.dailyCalTarget
        });

        const finalizeDraw = () => {
            const result = pickMealWithSmartAlgorithm({
                candidates,
                history: state.history,
                stats,
                smartWeightEnabled: state.smartWeightEnabled,
                filterMealTime: state.filterMealTime,
                excludeMealId
            });

            if (result) {
                state.currentDrawnMeal = result.meal;
                state.currentDrawnReason = result.reason;
                state.currentDrawnTone = result.tone;
                renderDrawnMealCard(result.meal, result.reason, result.tone, false);
            }
        };

        // 若使用者開啟系統「減少動態效果」，直接呈現結果不閃爍
        const prefersReducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        if (prefersReducedMotion) {
            finalizeDraw();
            return;
        }

        state.isDrawing = true;
        const startBtn = document.getElementById('btn-start-draw');
        const stage = document.getElementById('draw-stage');
        startBtn.disabled = true;
        stage.classList.add('is-rolling');

        let step = 0;
        const totalSteps = 14;
        const timer = setInterval(() => {
            const tempMeal = candidates[Math.floor(Math.random() * candidates.length)];
            renderDrawnMealCard(tempMeal, '', 'warn', true);
            step++;

            if (step >= totalSteps) {
                clearInterval(timer);
                finalizeDraw();
                state.isDrawing = false;
                startBtn.disabled = false;
                stage.classList.remove('is-rolling');
            }
        }, 65);
    }

    /**
     * 將餐點寫入用餐紀錄（抽餐確認與口袋名單直接記帳共用）
     */
    function logMealToHistory(meal, customMealTime = null) {
        if (!meal) return;
        const usedMealTime = customMealTime || state.filterMealTime || detectMealTimeByHour();

        const record = sanitizeHistoryRecord({
            id: 'rec_' + Date.now() + '_' + Math.floor(Math.random() * 1000),
            date: getDateStrOffset(0),
            time: getCurrentTimeStr(),
            mealTime: usedMealTime,
            name: meal.name,
            zone: meal.zone,
            cuisine: meal.cuisine,
            price: Number(meal.price),
            calories: Number(meal.calories),
            stars: Number(meal.stars) || 3
        });

        if (!record) return;
        state.history = sortHistoryDesc([record, ...state.history]);
        saveToStorage();
        renderAll();
        showToast(`已將「${record.name}」計入今日${usedMealTime}紀錄！`);
    }

    /**
     * 渲染口袋名單與歷史用餐紀錄表格（全程使用 escapeHTML 與事件委派，杜絕 XSS）
     */
    function renderMenuAndHistory() {
        document.getElementById('tab-menu-count').textContent = state.menu.length;
        document.getElementById('tab-history-count').textContent = state.history.length;

        // 1. 依搜尋與下拉條件過濾口袋名單
        const kw = state.menuSearchKeyword.trim().toLowerCase();
        const filteredMenu = state.menu.filter(item => {
            const matchKw = !kw || item.name.toLowerCase().includes(kw) || item.zone.toLowerCase().includes(kw);
            const matchZone = state.menuSearchZone === '全部區域' || item.zone === state.menuSearchZone;
            const matchCuisine = state.menuSearchCuisine === '全部類別' || item.cuisine === state.menuSearchCuisine;
            return matchKw && matchZone && matchCuisine;
        });

        const grid = document.getElementById('menu-cards-grid');
        if (state.menu.length === 0) {
            grid.innerHTML = `<div class="empty-state-box">目前口袋名單為空，請從上方表單新增您的校園周邊愛店！</div>`;
        } else if (filteredMenu.length === 0) {
            grid.innerHTML = `<div class="empty-state-box">找不到符合搜尋條件的口袋名單店家，請調整搜尋關鍵字或分類。</div>`;
        } else {
            grid.innerHTML = filteredMenu.map(item => {
                const safeId = escapeHTML(item.id);
                const safeName = escapeHTML(item.name);
                const safeZone = escapeHTML(item.zone);
                const safeCuisine = escapeHTML(item.cuisine);
                const timesLabel = Array.isArray(item.mealTimes) && item.mealTimes.length > 0
                    ? item.mealTimes.map(escapeHTML).join('・')
                    : '全時段';

                return `
                    <article class="store-card">
                        <div>
                            <div class="store-card-top">
                                <div class="store-tags">
                                    <span class="badge badge-orange">${safeZone}</span>
                                    <span class="badge badge-amber">${safeCuisine}</span>
                                </div>
                                <div class="store-card-actions">
                                    <button type="button" class="icon-btn" data-action="edit-store" data-id="${safeId}" title="編輯店家資訊" aria-label="編輯 ${safeName}">
                                        ✏️
                                    </button>
                                    <button type="button" class="icon-btn icon-btn--danger" data-action="delete-store" data-id="${safeId}" title="刪除此店家" aria-label="刪除 ${safeName}">
                                        ✕
                                    </button>
                                </div>
                            </div>
                            <h4 class="store-name">${safeName}</h4>
                            <p class="store-mealtimes-line">適用時段：${timesLabel}</p>
                        </div>
                        <div class="store-card-bottom">
                            <div class="store-stats">
                                <span class="store-price">$${Number(item.price).toLocaleString()}</span>
                                <span class="store-cal">${Number(item.calories).toLocaleString()} kcal</span>
                            </div>
                            <div class="store-bottom-right">
                                <span class="stars-text" style="font-size:0.74rem;font-weight:700;" title="營養均衡 ${item.stars} 星">${renderStars(item.stars)}</span>
                                <button type="button" class="btn btn-secondary btn-sm" data-action="quick-eat" data-id="${safeId}" title="直接將這家計入今日用餐紀錄">
                                    🍽️ 記帳
                                </button>
                            </div>
                        </div>
                    </article>
                `;
            }).join('');
        }

        // 2. 渲染用餐歷史明細表
        const tbody = document.getElementById('history-table-body');
        if (state.history.length === 0) {
            tbody.innerHTML = `
                <tr>
                    <td colspan="7" class="empty-state-box">
                        尚無用餐紀錄。可使用上方「開始智慧抽餐！」、口袋名單「🍽️ 記帳」、「➕ 手動補登紀錄」或點擊右上角「載入一週範例」！
                    </td>
                </tr>
            `;
        } else {
            tbody.innerHTML = state.history.map(rec => {
                const safeId = escapeHTML(rec.id);
                const safeDate = escapeHTML(rec.date);
                const safeTime = escapeHTML(rec.time || '');
                const safeMealTime = escapeHTML(rec.mealTime || '午餐');
                const safeName = escapeHTML(rec.name);
                const safeZone = escapeHTML(rec.zone);
                return `
                    <tr>
                        <td class="tabular-nums text-muted" style="font-size:0.78rem;white-space:nowrap;">${safeDate} ${safeTime}</td>
                        <td style="white-space:nowrap;"><span class="badge badge-amber">${safeMealTime}</span></td>
                        <td style="font-weight:700;">${safeName}</td>
                        <td class="text-muted" style="font-size:0.78rem;white-space:nowrap;">${safeZone}</td>
                        <td class="tabular-nums text-brand" style="font-weight:800;white-space:nowrap;">NT$ ${Number(rec.price).toLocaleString()}</td>
                        <td class="tabular-nums" style="font-size:0.8rem;font-weight:700;white-space:nowrap;">${Number(rec.calories).toLocaleString()} kcal</td>
                        <td style="text-align:right;white-space:nowrap;">
                            <button type="button" class="btn btn-ghost-danger btn-sm" data-action="delete-record" data-id="${safeId}">
                                刪除
                            </button>
                        </td>
                    </tr>
                `;
            }).join('');
        }
    }

    /**
     * 開啟「編輯口袋名單店家」對話框
     */
    function openEditStoreModal(storeId) {
        const target = state.menu.find(m => m.id === storeId);
        if (!target) return;

        const dialog = document.getElementById('modal-edit-store');
        if (!dialog) return;

        document.getElementById('edit-store-id').value = target.id;
        document.getElementById('edit-store-name').value = target.name;
        document.getElementById('edit-store-zone').value = target.zone;
        document.getElementById('edit-store-cuisine').value = target.cuisine;
        document.getElementById('edit-store-price').value = target.price;
        document.getElementById('edit-store-cal').value = target.calories;
        document.getElementById('edit-store-stars').value = String(target.stars || 3);

        const activeTimes = new Set(Array.isArray(target.mealTimes) ? target.mealTimes : ['早餐', '午餐', '晚餐', '宵夜']);
        document.querySelectorAll('input[name="edit-store-mealtime"]').forEach(cb => {
            cb.checked = activeTimes.has(cb.value);
        });

        if (typeof dialog.showModal === 'function') {
            dialog.showModal();
        } else {
            dialog.setAttribute('open', '');
        }
    }

    /**
     * 開啟「手動補登用餐紀錄」對話框
     */
    function openManualRecordModal() {
        const dialog = document.getElementById('modal-manual-record');
        if (!dialog) return;

        document.getElementById('manual-rec-date').value = getDateStrOffset(0);
        document.getElementById('manual-rec-time').value = getCurrentTimeStr();
        document.getElementById('manual-rec-mealtime').value = state.filterMealTime || detectMealTimeByHour();
        document.getElementById('manual-rec-name').value = '';
        document.getElementById('manual-rec-price').value = '';
        document.getElementById('manual-rec-cal').value = '';
        document.getElementById('manual-rec-stars').value = '3';

        if (typeof dialog.showModal === 'function') {
            dialog.showModal();
        } else {
            dialog.setAttribute('open', '');
        }
    }

    function closeDialog(dialog) {
        if (!dialog) return;
        if (typeof dialog.close === 'function') {
            dialog.close();
        } else {
            dialog.removeAttribute('open');
        }
    }

    /**
     * 一鍵載入一週範例 & JSON 匯出 / 匯入還原
     */
    function loadOneWeekDemo() {
        state.history = sortHistoryDesc(buildDemoHistory(getDateStrOffset));
        if (state.menu.length === 0) {
            state.menu = DEFAULT_MENU.map((m, i) => sanitizeMenuItem(m, i));
        }
        state.dailyBudget = 300;
        state.dailyCalTarget = 2000;
        document.getElementById('daily-budget-input').value = 300;
        document.getElementById('daily-cal-input').value = 2000;

        saveToStorage();
        renderAll();
        showToast('✨ 已成功載入近 7 日共 18 筆淡江外食範例紀錄！');
    }

    function exportBackupJSON() {
        const payload = {
            version: 2,
            exportedAt: new Date().toISOString(),
            settings: {
                dailyBudget: state.dailyBudget,
                dailyCalTarget: state.dailyCalTarget
            },
            menu: state.menu,
            history: state.history
        };
        const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `tku-dining-backup-${getDateStrOffset(0)}.json`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
        showToast('💾 已匯出 JSON 備份檔案！');
    }

    function handleImportJSONFile(file) {
        if (!file) return;
        if (file.size > 2 * 1024 * 1024) {
            showToast('檔案過大（超過 2MB），請確認是否為正確的備份檔', 'danger');
            return;
        }

        const reader = new FileReader();
        reader.onload = () => {
            try {
                const parsed = JSON.parse(String(reader.result || ''));
                const validation = validateBackupPayload(parsed);
                if (!validation.ok) {
                    showToast(validation.error, 'danger');
                    return;
                }

                const { menu, history, settings } = validation.data;
                if (menu.length > 0) state.menu = menu;
                state.history = history;
                state.dailyBudget = settings.dailyBudget;
                state.dailyCalTarget = settings.dailyCalTarget;

                document.getElementById('daily-budget-input').value = state.dailyBudget;
                document.getElementById('daily-cal-input').value = state.dailyCalTarget;

                saveToStorage();
                renderAll();
                showToast(`📥 成功還原備份（${state.menu.length} 家口袋名單、${state.history.length} 筆用餐紀錄）！`);
            } catch (err) {
                console.error('匯入 JSON 解析失敗：', err);
                showToast('JSON 檔案解析失敗，請確認檔案格式正確', 'danger');
            }
        };
        reader.readAsText(file, 'utf-8');
    }

    /**
     * 全畫面重繪協調器
     */
    function renderAll() {
        syncPriceSliderBounds();
        syncMealTimeButtonsUI();

        const stats = getSummaryStats({
            history: state.history,
            dailyBudget: state.dailyBudget,
            dailyCalTarget: state.dailyCalTarget
        });

        updateDashboardUI(stats);
        updateEligibleCountUI();

        Charts.updateCharts({
            stats,
            history: state.history,
            dailyCalTarget: state.dailyCalTarget,
            pieMode: state.pieMode,
            getDateStrOffset,
            escapeHTML
        });

        renderMenuAndHistory();
    }

    /**
     * 切換雙分頁（並同步 ARIA 狀態）
     */
    function switchTab(tabName) {
        const isMenu = tabName === 'menu';
        const tabBtnMenu = document.getElementById('tab-btn-menu');
        const tabBtnHistory = document.getElementById('tab-btn-history');
        const panelMenu = document.getElementById('tab-panel-menu');
        const panelHistory = document.getElementById('tab-panel-history');

        tabBtnMenu.classList.toggle('active', isMenu);
        tabBtnMenu.setAttribute('aria-selected', String(isMenu));
        tabBtnHistory.classList.toggle('active', !isMenu);
        tabBtnHistory.setAttribute('aria-selected', String(!isMenu));

        panelMenu.classList.toggle('hidden', !isMenu);
        panelHistory.classList.toggle('hidden', isMenu);
    }

    /**
     * 初始化與事件綁定
     */
    window.addEventListener('DOMContentLoaded', () => {
        loadFromStorage();
        renderAll();

        // 1. 每日餐費上限與熱量目標（輸入中不強制改寫輸入框文字，失焦時才正規化邊界）
        const budgetInput = document.getElementById('daily-budget-input');
        budgetInput.addEventListener('input', (e) => {
            const val = Number(e.target.value);
            if (Number.isFinite(val) && val >= 50 && val <= 10000) {
                state.dailyBudget = Math.round(val);
                saveToStorage();
                const stats = getSummaryStats({
                    history: state.history,
                    dailyBudget: state.dailyBudget,
                    dailyCalTarget: state.dailyCalTarget
                });
                updateDashboardUI(stats);
            }
        });
        budgetInput.addEventListener('change', (e) => {
            const clamped = Math.max(50, Math.min(10000, Math.round(Number(e.target.value) || 300)));
            state.dailyBudget = clamped;
            e.target.value = clamped;
            saveToStorage();
            renderAll();
        });

        const calInput = document.getElementById('daily-cal-input');
        calInput.addEventListener('input', (e) => {
            const val = Number(e.target.value);
            if (Number.isFinite(val) && val >= 500 && val <= 10000) {
                state.dailyCalTarget = Math.round(val);
                saveToStorage();
                const stats = getSummaryStats({
                    history: state.history,
                    dailyBudget: state.dailyBudget,
                    dailyCalTarget: state.dailyCalTarget
                });
                updateDashboardUI(stats);
                Charts.updateCharts({
                    stats,
                    history: state.history,
                    dailyCalTarget: state.dailyCalTarget,
                    pieMode: state.pieMode,
                    getDateStrOffset,
                    escapeHTML
                });
            }
        });
        calInput.addEventListener('change', (e) => {
            const clamped = Math.max(500, Math.min(10000, Math.round(Number(e.target.value) || 2000)));
            state.dailyCalTarget = clamped;
            e.target.value = clamped;
            saveToStorage();
            renderAll();
        });

        // 2. 智慧平衡加權模式開關
        document.getElementById('smart-weight-toggle').addEventListener('change', (e) => {
            state.smartWeightEnabled = e.target.checked;
            showToast(
                state.smartWeightEnabled ? '🧠 已開啟智慧平衡加權模式' : '🎲 已切換為純隨機均等機率模式',
                'success'
            );
        });

        // 3. 抽餐篩選器（商圈、餐期、預算滑桿、一鍵套用剩餘預算）
        document.getElementById('filter-zone').addEventListener('change', (e) => {
            state.filterZone = e.target.value;
            updateEligibleCountUI();
        });

        document.querySelectorAll('.mealtime-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                state.filterMealTime = btn.dataset.time;
                syncMealTimeButtonsUI();
                updateEligibleCountUI();
            });
        });

        const priceSlider = document.getElementById('filter-price-slider');
        priceSlider.addEventListener('input', (e) => {
            state.filterMaxPrice = Number(e.target.value);
            document.getElementById('filter-price-label').textContent = `NT$ ${state.filterMaxPrice}`;
            updateEligibleCountUI();
        });

        document.getElementById('btn-sync-remain-budget').addEventListener('click', () => {
            const stats = getSummaryStats({
                history: state.history,
                dailyBudget: state.dailyBudget,
                dailyCalTarget: state.dailyCalTarget
            });
            const sliderMax = Number(priceSlider.max) || 300;
            if (stats.remainBudget >= 50) {
                const targetPrice = Math.min(sliderMax, Math.max(50, Math.floor(stats.remainBudget / 10) * 10));
                state.filterMaxPrice = targetPrice;
                priceSlider.value = String(targetPrice);
                document.getElementById('filter-price-label').textContent = `NT$ ${targetPrice}`;
                updateEligibleCountUI();
                showToast(`已將單餐上限同步為今日剩餘預算範圍（NT$ ${targetPrice}）`);
            } else {
                state.filterMaxPrice = 100;
                priceSlider.value = '100';
                document.getElementById('filter-price-label').textContent = 'NT$ 100';
                updateEligibleCountUI();
                showToast('今日剩餘預算不足 $50，已為您切換至 $100 內銅板省錢篩選！', 'warning');
            }
        });

        // 4. 抽餐、接受、換一家重抽
        document.getElementById('btn-start-draw').addEventListener('click', () => startSmartDraw({ isRedraw: false }));
        document.getElementById('btn-redraw-meal').addEventListener('click', () => startSmartDraw({ isRedraw: true }));
        document.getElementById('btn-accept-meal').addEventListener('click', () => {
            if (state.currentDrawnMeal) {
                logMealToHistory(state.currentDrawnMeal, state.filterMealTime);
            }
        });

        // 5. 圖表維度切換
        const btnPieCuisine = document.getElementById('pie-mode-cuisine');
        const btnPieZone = document.getElementById('pie-mode-zone');
        btnPieCuisine.addEventListener('click', () => {
            state.pieMode = 'cuisine';
            btnPieCuisine.classList.add('active');
            btnPieZone.classList.remove('active');
            renderAll();
        });
        btnPieZone.addEventListener('click', () => {
            state.pieMode = 'zone';
            btnPieZone.classList.add('active');
            btnPieCuisine.classList.remove('active');
            renderAll();
        });

        // 6. 分頁切換
        document.getElementById('tab-btn-menu').addEventListener('click', () => switchTab('menu'));
        document.getElementById('tab-btn-history').addEventListener('click', () => switchTab('history'));

        // 7. 口袋名單搜尋與篩選列
        document.getElementById('search-menu-keyword').addEventListener('input', (e) => {
            state.menuSearchKeyword = e.target.value;
            renderMenuAndHistory();
        });
        document.getElementById('search-menu-zone').addEventListener('change', (e) => {
            state.menuSearchZone = e.target.value;
            renderMenuAndHistory();
        });
        document.getElementById('search-menu-cuisine').addEventListener('change', (e) => {
            state.menuSearchCuisine = e.target.value;
            renderMenuAndHistory();
        });

        // 8. 新增自訂店家表單（支援勾選適用餐期）
        document.getElementById('form-add-store').addEventListener('submit', (e) => {
            e.preventDefault();
            const name = document.getElementById('input-store-name').value.trim();
            const zone = document.getElementById('input-store-zone').value;
            const cuisine = document.getElementById('input-store-cuisine').value;
            const price = Number(document.getElementById('input-store-price').value);
            const calories = Number(document.getElementById('input-store-cal').value);
            const stars = Number(document.getElementById('input-store-stars').value);

            const selectedTimes = Array.from(document.querySelectorAll('input[name="add-store-mealtime"]:checked'))
                .map(cb => cb.value);

            if (selectedTimes.length === 0) {
                showToast('請至少勾選一個適用餐期（例如午餐或晚餐）！', 'warning');
                return;
            }

            const newItem = sanitizeMenuItem({
                id: 'custom_' + Date.now(),
                name,
                zone,
                cuisine,
                price,
                calories,
                stars,
                mealTimes: selectedTimes
            });

            if (!newItem) {
                showToast('請輸入有效的店家名稱、價格與熱量數值', 'warning');
                return;
            }

            state.menu.unshift(newItem);
            saveToStorage();
            renderAll();
            e.target.reset();
            // 恢復預設勾選午餐與晚餐
            document.querySelectorAll('input[name="add-store-mealtime"]').forEach(cb => {
                cb.checked = cb.value === '午餐' || cb.value === '晚餐';
            });
            showToast(`已將「${newItem.name}」加入${newItem.zone}口袋名單！`);
        });

        // 9. 口袋名單卡片事件委派（直接記帳 / 編輯 / 刪除）
        document.getElementById('menu-cards-grid').addEventListener('click', (e) => {
            const actionBtn = e.target.closest('button[data-action]');
            if (!actionBtn) return;
            const action = actionBtn.dataset.action;
            const id = actionBtn.dataset.id;
            if (!id) return;

            if (action === 'quick-eat') {
                const item = state.menu.find(m => m.id === id);
                if (item) logMealToHistory(item, state.filterMealTime);
            } else if (action === 'edit-store') {
                openEditStoreModal(id);
            } else if (action === 'delete-store') {
                const target = state.menu.find(m => m.id === id);
                state.menu = state.menu.filter(m => m.id !== id);
                saveToStorage();
                renderAll();
                showToast(`已從口袋名單移除「${target ? target.name : '該店家'}」`, 'warning');
            }
        });

        // 10. 歷史紀錄表格事件委派（刪除紀錄）
        document.getElementById('history-table-body').addEventListener('click', (e) => {
            const delBtn = e.target.closest('button[data-action="delete-record"]');
            if (!delBtn) return;
            const id = delBtn.dataset.id;
            state.history = state.history.filter(r => r.id !== id);
            saveToStorage();
            renderAll();
            showToast('已刪除該筆用餐紀錄', 'warning');
        });

        // 11. 編輯店家 Modal 送出與關閉
        const editStoreModal = document.getElementById('modal-edit-store');
        document.getElementById('btn-close-edit-modal').addEventListener('click', () => closeDialog(editStoreModal));
        document.getElementById('btn-cancel-edit-modal').addEventListener('click', () => closeDialog(editStoreModal));
        document.getElementById('form-edit-store').addEventListener('submit', (e) => {
            e.preventDefault();
            const id = document.getElementById('edit-store-id').value;
            const selectedTimes = Array.from(document.querySelectorAll('input[name="edit-store-mealtime"]:checked'))
                .map(cb => cb.value);

            if (selectedTimes.length === 0) {
                showToast('請至少勾選一個適用餐期！', 'warning');
                return;
            }

            const updated = sanitizeMenuItem({
                id,
                name: document.getElementById('edit-store-name').value,
                zone: document.getElementById('edit-store-zone').value,
                cuisine: document.getElementById('edit-store-cuisine').value,
                price: document.getElementById('edit-store-price').value,
                calories: document.getElementById('edit-store-cal').value,
                stars: document.getElementById('edit-store-stars').value,
                mealTimes: selectedTimes
            });

            if (!updated) {
                showToast('輸入資料有誤，請檢查價格與熱量範圍', 'warning');
                return;
            }

            state.menu = state.menu.map(item => (item.id === id ? updated : item));
            saveToStorage();
            closeDialog(editStoreModal);
            renderAll();
            showToast(`已更新「${updated.name}」的店家資訊！`);
        });

        // 12. 手動補登用餐紀錄 Modal 送出與關閉
        const manualRecModal = document.getElementById('modal-manual-record');
        document.getElementById('btn-open-manual-record').addEventListener('click', openManualRecordModal);
        document.getElementById('btn-close-manual-modal').addEventListener('click', () => closeDialog(manualRecModal));
        document.getElementById('btn-cancel-manual-modal').addEventListener('click', () => closeDialog(manualRecModal));
        document.getElementById('form-manual-record').addEventListener('submit', (e) => {
            e.preventDefault();
            const record = sanitizeHistoryRecord({
                id: 'manual_' + Date.now(),
                date: document.getElementById('manual-rec-date').value,
                time: document.getElementById('manual-rec-time').value,
                mealTime: document.getElementById('manual-rec-mealtime').value,
                name: document.getElementById('manual-rec-name').value,
                zone: document.getElementById('manual-rec-zone').value,
                cuisine: document.getElementById('manual-rec-cuisine').value,
                price: document.getElementById('manual-rec-price').value,
                calories: document.getElementById('manual-rec-cal').value,
                stars: document.getElementById('manual-rec-stars').value
            });

            if (!record) {
                showToast('請完整填寫餐點名稱、金額與熱量', 'warning');
                return;
            }

            state.history = sortHistoryDesc([record, ...state.history]);
            saveToStorage();
            closeDialog(manualRecModal);
            renderAll();
            showToast(`已補登「${record.name}」至 ${record.date} 用餐紀錄！`);
        });

        // 13. Demo 載入、JSON 匯出與 JSON 匯入還原
        document.getElementById('btn-load-demo').addEventListener('click', loadOneWeekDemo);
        document.getElementById('btn-export-json').addEventListener('click', exportBackupJSON);

        const importFileInput = document.getElementById('input-import-file');
        document.getElementById('btn-import-json').addEventListener('click', () => importFileInput.click());
        importFileInput.addEventListener('change', (e) => {
            const file = e.target.files && e.target.files[0];
            if (file) {
                handleImportJSONFile(file);
            }
            e.target.value = '';
        });

        // 14. 清空重置資料（二次點擊確認）
        const resetBtn = document.getElementById('btn-reset-all');
        const resetText = document.getElementById('btn-reset-text');
        resetBtn.addEventListener('click', () => {
            const step = resetBtn.dataset.confirmStep;
            if (step === '0') {
                resetBtn.dataset.confirmStep = '1';
                resetBtn.className = 'btn btn-danger-confirm';
                resetText.textContent = '再按一次確認清空！';
                showToast('請在 3 秒內再次點擊按鈕以確認清空並還原預設名單', 'warning');

                clearTimeout(resetConfirmTimer);
                resetConfirmTimer = setTimeout(() => {
                    resetBtn.dataset.confirmStep = '0';
                    resetBtn.className = 'btn btn-ghost-danger';
                    resetText.textContent = '清空重置資料';
                }, 3000);
            } else {
                clearTimeout(resetConfirmTimer);
                resetBtn.dataset.confirmStep = '0';
                resetBtn.className = 'btn btn-ghost-danger';
                resetText.textContent = '清空重置資料';

                state.menu = DEFAULT_MENU.map((m, i) => sanitizeMenuItem(m, i));
                state.history = [];
                state.dailyBudget = 300;
                state.dailyCalTarget = 2000;
                state.currentDrawnMeal = null;
                document.getElementById('daily-budget-input').value = 300;
                document.getElementById('daily-cal-input').value = 2000;
                document.getElementById('draw-result-view').classList.add('hidden');
                document.getElementById('draw-idle-view').classList.remove('hidden');

                saveToStorage();
                renderAll();
                showToast('已重置為預設 18 家口袋名單並清空所有用餐紀錄', 'danger');
            }
        });
    });
})();

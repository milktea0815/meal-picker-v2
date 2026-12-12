/**
 * 雙視角圖表視覺化模組（Chart.js 封裝 + 離線無 CDN 自動降級長條視圖）
 * 確保即使校園網路不穩或 Chart.js CDN 無法載入，整站互動功能與視覺統計依然正常運作
 */
(function (root) {
    'use strict';

    const PALETTE = [
        '#ea580c', // 柿子橘
        '#d97706', // 琥珀黃
        '#059669', // 翡翠綠
        '#0d9488', // 湖水青
        '#0284c7', // 晴空藍
        '#e11d48', // 珊瑚紅
        '#64748b'  // 岩灰
    ];

    let doughnutChartInstance = null;
    let calorieBarChartInstance = null;

    function renderOfflineDoughnutFallback(containerEl, entries, total, escapeHTML) {
        if (!containerEl) return;
        if (entries.length === 0 || total <= 0) {
            containerEl.innerHTML = '';
            return;
        }
        containerEl.innerHTML = `
            <div class="fallback-chart-list">
                ${entries.map(([label, val], idx) => {
                    const pct = Math.round((val / total) * 100);
                    const color = PALETTE[idx % PALETTE.length];
                    return `
                        <div class="fallback-row">
                            <span style="font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHTML(label)}</span>
                            <div class="fallback-bar-bg">
                                <div class="fallback-bar-fill" style="width:${pct}%;background:${color};"></div>
                            </div>
                            <span class="tabular-nums" style="text-align:right;font-weight:700;">$${val} (${pct}%)</span>
                        </div>
                    `;
                }).join('')}
            </div>
        `;
    }

    function renderOfflineCalorieFallback(containerEl, dayLabels, dailyCalories, dailyCalTarget, escapeHTML) {
        if (!containerEl) return;
        const maxVal = Math.max(dailyCalTarget, ...dailyCalories, 1);
        containerEl.innerHTML = `
            <div class="fallback-chart-list">
                ${dayLabels.map((label, idx) => {
                    const cal = dailyCalories[idx];
                    const pct = Math.min(100, Math.round((cal / maxVal) * 100));
                    const isOver = cal > dailyCalTarget;
                    const color = isOver ? '#f43f5e' : '#10b981';
                    return `
                        <div class="fallback-row">
                            <span class="tabular-nums" style="font-weight:700;">${escapeHTML(label)}</span>
                            <div class="fallback-bar-bg">
                                <div class="fallback-bar-fill" style="width:${pct}%;background:${color};"></div>
                            </div>
                            <span class="tabular-nums" style="text-align:right;font-weight:700;color:${isOver ? '#e11d48' : '#334155'};">${cal} kcal</span>
                        </div>
                    `;
                }).join('')}
            </div>
        `;
    }

    function updateCharts({ stats, history, dailyCalTarget, pieMode, getDateStrOffset, escapeHTML }) {
        const weekRecords = stats.weekRecords || [];

        // 1. 整理本週花費佔比資料
        const groupKey = pieMode === 'cuisine' ? 'cuisine' : 'zone';
        const groupMap = {};
        weekRecords.forEach(r => {
            const key = r[groupKey] || '其他';
            groupMap[key] = (groupMap[key] || 0) + Number(r.price || 0);
        });

        const sortedEntries = Object.entries(groupMap).sort((a, b) => b[1] - a[1]);
        const labels = sortedEntries.map(e => e[0]);
        const values = sortedEntries.map(e => e[1]);
        const totalWeekSpent = values.reduce((a, b) => a + b, 0);
        const hasData = totalWeekSpent > 0;

        const emptyHintEl = document.getElementById('doughnut-empty-hint');
        if (emptyHintEl) {
            emptyHintEl.classList.toggle('hidden', hasData);
        }

        // 2. 整理近 7 日每日熱量資料
        const last7Dates = [];
        const dayLabels = [];
        for (let i = 6; i >= 0; i--) {
            const dStr = getDateStrOffset(-i);
            last7Dates.push(dStr);
            const parts = dStr.split('-');
            dayLabels.push(`${parts[1]}/${parts[2]}${i === 0 ? '(今)' : ''}`);
        }

        const dailyCalories = last7Dates.map(dStr =>
            history.filter(r => r.date === dStr).reduce((sum, r) => sum + Number(r.calories || 0), 0)
        );

        const doughnutCanvas = document.getElementById('spendingDoughnutChart');
        const calorieCanvas = document.getElementById('calorieTrendChart');
        const doughnutFallback = document.getElementById('doughnut-fallback');
        const calorieFallback = document.getElementById('calorie-fallback');

        // 若 Chart.js CDN 離線或遭阻擋，自動啟用純 CSS 視覺化降級渲染，絕不拋出例外中斷系統
        if (typeof root.Chart === 'undefined') {
            if (doughnutCanvas) doughnutCanvas.classList.add('hidden');
            if (calorieCanvas) calorieCanvas.classList.add('hidden');
            if (doughnutFallback) {
                doughnutFallback.classList.remove('hidden');
                renderOfflineDoughnutFallback(doughnutFallback, sortedEntries, totalWeekSpent, escapeHTML);
            }
            if (calorieFallback) {
                calorieFallback.classList.remove('hidden');
                renderOfflineCalorieFallback(calorieFallback, dayLabels, dailyCalories, dailyCalTarget, escapeHTML);
            }
            return;
        }

        if (doughnutCanvas) doughnutCanvas.classList.remove('hidden');
        if (calorieCanvas) calorieCanvas.classList.remove('hidden');
        if (doughnutFallback) doughnutFallback.classList.add('hidden');
        if (calorieFallback) calorieFallback.classList.add('hidden');

        try {
            // --- 圖表一：甜甜圈花費佔比圖 ---
            if (doughnutCanvas) {
                const ctxDoughnut = doughnutCanvas.getContext('2d');
                if (doughnutChartInstance) doughnutChartInstance.destroy();

                doughnutChartInstance = new root.Chart(ctxDoughnut, {
                    type: 'doughnut',
                    data: {
                        labels: hasData ? labels : ['尚無資料'],
                        datasets: [{
                            data: hasData ? values : [1],
                            backgroundColor: hasData
                                ? labels.map((_, i) => PALETTE[i % PALETTE.length])
                                : ['#f1f5f9'],
                            borderWidth: 2,
                            borderColor: '#ffffff',
                            hoverOffset: 6
                        }]
                    },
                    options: {
                        responsive: true,
                        maintainAspectRatio: false,
                        cutout: '62%',
                        plugins: {
                            legend: {
                                position: 'bottom',
                                labels: {
                                    font: { family: '"Plus Jakarta Sans", "Noto Sans TC", sans-serif', size: 11, weight: '700' },
                                    padding: 12,
                                    usePointStyle: true
                                }
                            },
                            tooltip: {
                                enabled: hasData,
                                callbacks: {
                                    label: function (ctx) {
                                        const val = ctx.parsed || 0;
                                        const sum = ctx.dataset.data.reduce((a, b) => a + b, 0);
                                        const pct = sum > 0 ? Math.round((val / sum) * 100) : 0;
                                        return ` ${ctx.label}: NT$ ${val.toLocaleString()} (${pct}%)`;
                                    }
                                }
                            }
                        }
                    }
                });
            }

            // --- 圖表二：近 7 日熱量趨勢混合長條圖 ---
            if (calorieCanvas) {
                const barColors = dailyCalories.map(cal =>
                    cal > dailyCalTarget ? '#f43f5e' : '#10b981'
                );

                const ctxBar = calorieCanvas.getContext('2d');
                if (calorieBarChartInstance) calorieBarChartInstance.destroy();

                calorieBarChartInstance = new root.Chart(ctxBar, {
                    type: 'bar',
                    data: {
                        labels: dayLabels,
                        datasets: [
                            {
                                label: '當日攝取熱量 (kcal)',
                                data: dailyCalories,
                                backgroundColor: barColors,
                                borderRadius: 7,
                                maxBarThickness: 38,
                                order: 2
                            },
                            {
                                label: `每日建議上限 (${dailyCalTarget} kcal)`,
                                data: Array(7).fill(dailyCalTarget),
                                type: 'line',
                                borderColor: '#e11d48',
                                borderWidth: 2,
                                borderDash: [6, 4],
                                pointRadius: 0,
                                fill: false,
                                order: 1
                            }
                        ]
                    },
                    options: {
                        responsive: true,
                        maintainAspectRatio: false,
                        scales: {
                            y: {
                                beginAtZero: true,
                                suggestedMax: Math.max(dailyCalTarget + 350, ...dailyCalories),
                                grid: { color: '#f1f5f9' },
                                ticks: {
                                    callback: val => `${val} kcal`,
                                    font: { size: 11 }
                                }
                            },
                            x: {
                                grid: { display: false },
                                ticks: {
                                    font: { family: '"Plus Jakarta Sans", "Noto Sans TC", sans-serif', size: 11, weight: '700' }
                                }
                            }
                        },
                        plugins: {
                            legend: {
                                position: 'bottom',
                                labels: {
                                    font: { family: '"Plus Jakarta Sans", "Noto Sans TC", sans-serif', size: 11, weight: '700' },
                                    usePointStyle: true
                                }
                            }
                        }
                    }
                });
            }
        } catch (err) {
            console.warn('Chart.js 渲染異常，已切換為離線視覺化模式：', err);
        }
    }

    root.MealPickerCharts = {
        updateCharts
    };
})(typeof globalThis !== 'undefined' ? globalThis : this);

const sliderLabels = {
    1: '⭐',
    2: '⭐⭐',
    3: '⭐⭐⭐',
    4: '⭐⭐⭐⭐',
    5: '⭐⭐⭐⭐⭐'
};

// 取得滑桿值轉換為課程意見的實際等級（左高右低）
function resolveCourseLevel(raw) {
    const numeric = Number(raw);
    if (Number.isNaN(numeric)) return 5;
    return 6 - numeric; // 1 -> 5(非常符合), 5 -> 1(非常不符合)
}

// 填寫「學習自評」區塊，回傳實際填寫的題數
function fillSelfEvaluation() {
    const groups = new Map();
    for (const radio of document.querySelectorAll('input[type="radio"][id^="id_t1_"]:enabled')) {
        if (!radio.name) continue;
        // 未指定 value 時，radio.value 會回傳 "on"。
        const raw = radio.getAttribute('value')?.trim();
        const value = raw && Number.isFinite(Number(raw)) ? Number(raw) : Number(radio.id.match(/_g(\d+)/)?.[1]);
        if (!Number.isFinite(value)) continue;

        if (!groups.has(radio.form)) groups.set(radio.form, new Map());
        const formGroups = groups.get(radio.form);
        if (!formGroups.has(radio.name) || value > formGroups.get(radio.name).value) {
            formGroups.set(radio.name, { radio, value });
        }
    }

    let filled = 0;
    for (const formGroups of groups.values()) {
        for (const { radio } of formGroups.values()) {
            if (!radio.checked) {
                radio.checked = true;
                radio.dispatchEvent(new Event('input', { bubbles: true }));
                radio.dispatchEvent(new Event('change', { bubbles: true }));
            }
            filled++;
        }
    }
    return filled;
}

function fillCourseSurvey(level) {
    if (!Number.isInteger(level) || level < 1 || level > 5) return 0;
    const survey = document.querySelector('#part2');
    if (!survey) return 0;

    // executeScript 每次重新建立函式。以擴充功能隔離環境記住同一份文件中自動填入的內容。
    const state = (globalThis.ntnuAutofill ??= { reasons: new WeakSet(), comments: new WeakMap() });
    const forms = new Set();
    function notify(field) {
        field.dispatchEvent(new Event('input', { bubbles: true }));
        field.dispatchEvent(new Event('change', { bubbles: true }));
    }

    const comments = Array.from(document.querySelectorAll('textarea[name="n_textComments"]'));
    const score = (radio) => radio.id.match(/_g(\d+)/)?.[1] ?? radio.getAttribute('value');
    let filled = 0;
    for (const question of survey.querySelectorAll('.jumbotron')) {
        const radios = Array.from(question.querySelectorAll('input[type="radio"]'));
        const target = radios.find((radio) => score(radio) === String(level) && radio.matches(':enabled'));
        if (!target) continue;
        const form = target.form;
        if (!/^id_.+_g\d+/.test(target.id) && !comments.some((field) => field.form === form)) continue;

        if (!target.checked) {
            target.checked = true;
            notify(target);
        }
        if (!target.checked) continue;
        filled++;
        forms.add(form);

        for (const radio of radios) {
            if (!radio.id || radio.name !== target.name || radio.form !== form) continue;
            for (const box of document.getElementsByName('qq' + radio.id.slice(2))) {
                if (!box.matches('input[type="checkbox"]:enabled') || box.form !== form) continue;
                if (radio === target && !box.checked) {
                    box.checked = true;
                    notify(box);
                    state.reasons.add(box);
                    // 使用者手動更動後，後續切換分數不再清除這個選項。
                    box.addEventListener('change', () => state.reasons.delete(box), { once: true });
                } else if (radio !== target && state.reasons.delete(box) && box.checked) {
                    box.checked = false;
                    notify(box);
                }
            }
        }
    }

    const commentByLevel = {
        5: '泰鼎了！',
        4: '不差太還差一點，像極了我的成績。',
        3: '掉進水裡撲通撲通，但還能游回來。',
        2: '肯定有什麼誤會。',
        1: '六星好評。'
    };
    for (const field of comments) {
        if (!forms.has(field.form) || field.matches(':disabled, [readonly]')) continue;
        if (state.comments.has(field) ? field.value !== state.comments.get(field) : field.value !== '') continue;
        if (field.value === commentByLevel[level]) continue;
        field.value = commentByLevel[level];
        state.comments.set(field, field.value);
        notify(field);
    }
    return filled;
}

const courseLabelMap = {
    1: '非常不符合',
    2: '不符合',
    3: '普通',
    4: '符合',
    5: '非常符合'
};

// 於擴充功能畫面內顯示提示訊息（取代會卡住 iframe 的 alert）
const statusEl = document.getElementById('status');
let statusTimer = null;
function showStatus(message) {
    if (!statusEl) return;
    statusEl.textContent = message;
    statusEl.classList.add('visible');
    if (statusTimer) {
        clearTimeout(statusTimer);
    }
    statusTimer = setTimeout(() => {
        statusEl.classList.remove('visible');
    }, 2800);
}

// 在目前分頁（含所有 iframe）執行注入函式，並彙整各 frame 回傳的填寫題數
async function runInPage(func, args, onDone) {
    try {
        const tabs = await browser.tabs.query({
            active: true,
            currentWindow: true
        });
        if (!tabs || !tabs[0]) {
            showStatus('找不到作用中的分頁');
            return;
        }

        const injectionResults = await browser.scripting.executeScript({
            target: {
                tabId: tabs[0].id,
                allFrames: true
            },
            func: func,
            args: args
        });

        const total = (injectionResults || []).reduce((sum, item) => {
            return sum + (typeof item.result === 'number' ? item.result : 0);
        }, 0);
        if (typeof onDone === 'function') onDone(total);
    } catch (error) {
        console.error(error);
        showStatus('無法在此頁面執行，請確認位於問卷頁面');
    }
}

// 兩個學習自評按鈕都選擇最高分。
function handleSelfEvaluation() {
    runInPage(fillSelfEvaluation, [], (count) => {
        showStatus(count > 0 ? `學習自評已填寫 ${count} 題` : '找不到可填寫的學習自評欄位');
    });
}

document.getElementById('self-pass').addEventListener('click', handleSelfEvaluation);
document.getElementById('self-fail').addEventListener('click', handleSelfEvaluation);

// 更新滑桿標籤文字
const courseSlider = document.getElementById('course-slider');
const courseSliderText = document.getElementById('course-slider-text');
function updateSliderText() {
    const level = resolveCourseLevel(courseSlider.value);
    const label = sliderLabels[level] || `${level} 分`;
    courseSliderText.textContent = label;
}
courseSlider.addEventListener('input', updateSliderText);
updateSliderText();

// 套用課程意見調查
document.getElementById('apply-course').addEventListener('click', () => {
    const level = resolveCourseLevel(courseSlider.value);
    const label = courseLabelMap[level] || `${level} 分`;
    runInPage(fillCourseSurvey, [level], (count) => {
        showStatus(count > 0 ? `課程意見調查已填為「${label}」` : '找不到可填寫的課程意見欄位');
    });
});

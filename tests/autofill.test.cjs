// npm install --no-save --no-package-lock jsdom@26
// node --test tests/autofill.test.cjs
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { JSDOM } = require('jsdom');

const source = fs.readFileSync(require.resolve('../popup.js'), 'utf8');
const popup = fs.readFileSync(require.resolve('../popup.html'), 'utf8');

function fixture(html) {
    const { window } = new JSDOM(popup, { runScripts: 'outside-only' });
    window.eval(source);
    window.document.body.innerHTML = html;
    return window;
}

const survey = `<div id="part2"><div class="jumbotron">
    <input type="radio" name="q" id="id_q_g1">
    <input type="radio" name="q" id="id_q_g5">
    <input type="checkbox" name="qq_q_g1" id="low">
    <input type="checkbox" name="qq_q_g5" id="high">
    <input type="checkbox" name="qq_q_g5" id="manual" checked>
</div></div>`;
const comment = '<textarea name="n_textComments"></textarea>';

test('changing score updates generated text and removes only automatic reasons', () => {
    const w = fixture(survey + comment);
    const field = w.document.querySelector('textarea');
    let changes = 0;
    w.document.addEventListener('change', () => changes++);
    assert.equal(w.fillCourseSurvey(5), 1);
    assert.equal(changes, 3);
    assert.equal(w.fillCourseSurvey(5), 1);
    assert.equal(changes, 3);
    const previous = field.value;
    w.fillCourseSurvey(1);
    assert.notEqual(field.value, previous);
    assert.equal(w.high.checked, false);
    assert.equal(w.low.checked, true);
    assert.equal(w.manual.checked, true);
});

test('preserves existing text and manual edits, including clearing generated text', () => {
    const w = fixture(survey + comment);
    const field = w.document.querySelector('textarea');
    field.value = '我的想法';
    w.fillCourseSurvey(5);
    assert.equal(field.value, '我的想法');
    w.high.click();
    w.high.click();
    w.fillCourseSurvey(1);
    assert.equal(w.high.checked, true);
    const other = fixture(survey + comment);
    other.fillCourseSurvey(5);
    other.document.querySelector('textarea').value = '';
    other.fillCourseSurvey(1);
    assert.equal(other.document.querySelector('textarea').value, '');
});

test('ignores non-survey pages, disabled targets, unmatched scores and other forms', () => {
    for (const html of [comment, '<div id="part2"></div>' + comment, survey.replace('id="id_q_g5"', 'disabled') + comment]) {
        const w = fixture(html);
        assert.equal(w.fillCourseSurvey(5), 0);
        assert.equal(w.document.querySelector('textarea').value, '');
    }
    const w = fixture('<form>' + survey + '</form><form>' + comment + '</form>');
    assert.equal(w.fillCourseSurvey(2), 0);
    assert.equal(w.fillCourseSurvey(5), 1);
    assert.equal(w.document.querySelector('textarea').value, '');
});

test('self evaluation falls back to the ID when value is absent and skips disabled inputs', () => {
    const w = fixture(`<input type="radio" name="s" id="id_t1_g1" value="1">
        <input type="radio" name="s" id="id_t1_g4">
        <input type="radio" name="s" id="id_t1_g5" disabled>`);
    assert.equal(w.fillSelfEvaluation(), 1);
    assert.equal(w.id_t1_g4.checked, true);
});

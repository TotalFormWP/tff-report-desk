"""End-to-end click-through of the trainer site in demo mode (no accounts needed).
Usage: python3 tests/ui-demo.py <base_url> <screenshot_dir>"""
import sys, os
from playwright.sync_api import sync_playwright, expect

BASE, OUT = sys.argv[1], sys.argv[2]
os.makedirs(OUT, exist_ok=True)
errors = []

def shot(page, name):
    page.screenshot(path=f'{OUT}/{name}.png', full_page=False)

with sync_playwright() as p:
    b = p.chromium.launch()
    page = b.new_page(viewport={'width': 1280, 'height': 900})
    page.on('pageerror', lambda e: errors.append(f'pageerror: {e}'))
    page.on('console', lambda m: errors.append(f'console {m.type}: {m.text}') if m.type == 'error' and 'fonts.g' not in m.text else None)
    page.goto(f'{BASE}/?demo#/')
    expect(page.get_by_role('heading', name='Evaluations')).to_be_visible(timeout=15000)
    expect(page.get_by_text('Mila Kostel')).to_be_visible()
    shot(page, '01-list')

    # 1. Re-test for Mila: baseline loads automatically.
    page.goto(f'{BASE}/?demo#/clients')
    page.locator('li', has_text='Mila Kostel').get_by_role('link', name='Evaluate').click()
    expect(page.get_by_role('heading', name='Re-test · Mila Kostel')).to_be_visible()
    expect(page.get_by_text('Comparing with the baseline')).to_be_visible()
    shot(page, '02-retest-top')

    # Half-filled grip (right only) must block saving.
    page.fill('#f0-r', '63')
    page.get_by_role('button', name='Save', exact=True).click()
    expect(page.get_by_text('Finish or skip these tests')).to_be_visible()
    expect(page.locator('#out')).to_contain_text('Best left (lb) is missing')

    # Fill every test.
    vals = {'#f0-l': '60', '#f1-v': '66', '#f2-v': '24', '#f3-v': '12.8', '#f4-v': '17', '#f5-v': '20.6',
            '#f6-r': '5.4', '#f6-l': '5.5', '#f7-s10': '1.98', '#f7-s20': '3.51', '#f8-r': '34', '#f8-l': '31'}
    for sel, v in vals.items():
        page.fill(sel, v)
    expect(page.locator('#band0')).to_contain_text('Above average for a 14-year-old girl')
    expect(page.locator('#band0')).to_contain_text('since baseline')
    expect(page.locator('#band6')).to_contain_text('Tracked')
    expect(page.locator('#band4')).to_contain_text('At or above average')
    shot(page, '03-retest-filled')
    page.fill('#cn', 'Ankle is holding up well. Next block: more single-leg power and deceleration work.')
    page.get_by_role('button', name='Save & write report').click()

    # 2. Review: text written, preview shown, numbers checked, rating shown to trainer only.
    expect(page.get_by_role('heading', name='Review report')).to_be_visible()
    expect(page.locator('#editor textarea').first).to_be_visible(timeout=15000)
    expect(page.locator('#warn')).to_be_visible()
    frame = page.frame_locator('#pv')
    expect(frame.get_by_text('Progress Since Baseline')).to_be_visible(timeout=15000)
    expect(frame.locator('.masthead .title').first).to_have_text('Post Evaluation Report')
    html = page.locator('#pv').get_attribute('srcdoc')
    for bad in ['Above average', 'Excellent', 'percentile', 'Tracked']:
        assert bad not in html.split('<script>')[0].split('<div id="src">')[1], f'report contains {bad}'
    # Invented number gets flagged live.
    ta = page.locator('#editor textarea[data-k="tests"]').first
    ta.fill(ta.input_value() + ' She is in the 92nd percentile.')
    expect(page.locator('#warn')).to_contain_text('92')
    shot(page, '04-review')
    page.get_by_role('button', name='Send to my email').click()
    expect(page.get_by_text('On its way')).to_be_visible()
    shot(page, '05-sent')

    # 3. New minor client without consent is blocked; adding consent fixes it.
    page.goto(f'{BASE}/?demo#/client/new')
    page.fill('#nm', 'Leo Park'); page.fill('#dob', '2015-04-02')
    page.select_option('#sex', 'male'); page.select_option('#pr', 'he/him'); page.select_option('#sp', 'baseball')
    expect(page.locator('#minor')).to_be_visible()
    page.get_by_role('button', name='Save client').click()
    page.get_by_role('link', name='Start evaluation').click()
    expect(page.get_by_text('Record parent or guardian consent')).to_be_visible()
    page.fill('#f0-r', '40'); page.fill('#f0-l', '38')
    for i in range(1, 12):
        if page.locator(f'[data-skip="{i}"]').count():
            page.check(f'[data-skip="{i}"]')
    page.get_by_role('button', name='Save', exact=True).click()
    expect(page.locator('#out')).to_contain_text('consent')
    shot(page, '06-minor-blocked')

    # 4. Older adult: Senior Fitness Test ratings and movement assessment.
    page.goto(f'{BASE}/?demo#/clients')
    page.locator('li', has_text='Robert Hale').get_by_role('link', name='Evaluate').click()
    expect(page.get_by_text('Older adult, 60+')).to_be_visible()
    page.fill('#f2-v', '13')
    expect(page.locator('#band2')).to_contain_text('Within the normal range for men 70–74')
    page.check('[data-flag="shoulder"]')
    expect(page.locator('.trow.skipped', has_text='30-Second Arm Curl')).to_be_visible()
    shot(page, '07-senior')

    # 5. Phone layout.
    m = b.new_page(viewport={'width': 390, 'height': 844}, device_scale_factor=2)
    m.goto(f'{BASE}/?demo#/clients')
    m.locator('li', has_text='Mila Kostel').get_by_role('link', name='Evaluate').click()
    expect(m.get_by_role('heading', name='Re-test · Mila Kostel')).to_be_visible()
    overflow = m.evaluate('document.documentElement.scrollWidth > window.innerWidth + 1')
    assert not overflow, 'horizontal scroll on phone'
    small = m.evaluate('''[...document.querySelectorAll('button, .btn, input, select')].filter(e => e.offsetParent && e.getBoundingClientRect().height < 43 && e.type !== 'checkbox').map(e => (e.id || e.textContent || e.name).trim().slice(0, 30))''')
    m.screenshot(path=f'{OUT}/08-phone.png')
    b.close()

print('small tap targets:', small)
print('errors:', errors)
print('UI DEMO PASSED')

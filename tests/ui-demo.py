"""End-to-end click-through of the trainer site in demo mode (no accounts needed).
Usage: python3 tests/ui-demo.py <base_url> <screenshot_dir>"""
import re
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
    page.goto(f'{BASE}/?demo#/evals')
    expect(page.get_by_role('heading', name='Evaluations')).to_be_visible(timeout=15000)
    expect(page.get_by_text('Eddy Paez')).to_be_visible()  # who tested shows on the list
    expect(page.get_by_text('Mila Kostel')).to_be_visible()
    shot(page, '01-list')

    # 1. Re-test for Mila: baseline loads automatically.
    page.goto(f'{BASE}/?demo#/clients')
    page.locator('li', has_text='Mila Kostel').get_by_role('link', name='Evaluate').click()
    expect(page.get_by_role('heading', name='Re-test · Mila Kostel')).to_be_visible()
    expect(page.get_by_text('Comparing with the baseline')).to_be_visible()
    # Shared login: tester remembered from the last pick? None yet in this browser, so pick one.
    page.select_option('#who', label='Eddy Paez')
    # What's typical shows before anything is entered.
    expect(page.locator('.trow').nth(0).locator('.typical')).to_contain_text('girls age 14')
    expect(page.locator('.trow').nth(4).locator('.typical')).to_contain_text('10 reps (average)')
    shot(page, '02-retest-top')

    # Half-filled grip (right only) must block saving.
    page.fill('#f0-r', '63')
    page.get_by_role('button', name='Save', exact=True).click()
    expect(page.get_by_text('Fix these before saving')).to_be_visible()
    expect(page.locator('#out')).to_contain_text('Best left (lb) is missing')

    # Fill every test.
    vals = {'#f0-l': '60', '#f1-v': '66', '#f2-v': '24', '#f3-v': '12.8', '#f4-v': '17', '#f5-v': '20.6',
            '#f6-r': '5.4', '#f6-l': '5.5', '#f7-s10': '1.98', '#f7-s20': '3.51', '#f8-r': '34', '#f8-l': '31'}
    for sel, v in vals.items():
        page.fill(sel, v)
    expect(page.locator('#band0')).to_contain_text('Above average for a 14-year-old girl')
    expect(page.locator('#band0')).to_contain_text('since baseline')
    expect(page.locator('#band0')).to_contain_text('printed on the report')
    expect(page.locator('#band6')).to_contain_text('Tracked')
    expect(page.locator('#band4')).to_contain_text('PASS')
    expect(page.locator('#band4')).to_contain_text('Passed the standard version for the first time')
    expect(page.locator('#band4')).to_contain_text('shown to you only')
    # Progression: sit-ups too easy, so add the harder version.
    page.check('[data-harder="2"]')
    page.fill('#x2-v', '17')
    expect(page.locator('#band2')).to_contain_text('+ ')
    # FAIL on the flexed-arm hang needs the dead hang recorded; then undo it.
    page.check('[data-fail="3"]')
    expect(page.locator('#band3')).to_contain_text('Seconds held is missing')
    page.get_by_role('button', name='Save', exact=True).click()
    expect(page.locator('#out')).to_contain_text('Flexed-Arm Hang')
    page.fill('#x3-v', '20')
    expect(page.locator('#band3')).to_contain_text('FAIL')
    shot(page, '03a-fail')
    page.uncheck('[data-fail="3"]')
    page.fill('#f3-v', '12.8')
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
    body = html.split('<script>')[0].split('<div id="src">')[1]
    for bad in ['Tracked', 'FAIL', 'shown to you only']:
        assert bad not in body, f'report contains {bad}'
    # Comparisons print only for tests backed by solid published studies (grip yes, push-ups no).
    expect(frame.locator('.row', has_text='Grip Strength').locator('.cmp')).to_be_visible()
    expect(frame.locator('.row', has_text='Push-Up').locator('.cmp')).to_have_count(0)
    # Invented number gets flagged live.
    ta = page.locator('#editor textarea[data-k="tests"]').first
    ta.fill(ta.input_value() + ' She is in the 92nd percentile.')
    expect(page.locator('#warn')).to_contain_text('92')
    expect(page.get_by_text('Signed: Eddy Paez, NASM-CPT')).to_be_visible()
    expect(frame.get_by_text('What it shows').first).to_be_visible()
    expect(frame.get_by_text('Passed the standard version for the first time').first).to_be_visible()
    shot(page, '04-review')
    expect(page.get_by_role('button', name='Email PDF')).to_have_count(0)
    with page.expect_download():
        page.get_by_role('button', name='Download PDF').click()
    expect(page.get_by_text('PDF downloaded')).to_be_visible()
    expect(page.locator('h1 + .chip, .chip').first).to_contain_text('Downloaded')
    shot(page, '05-sent')

    # 3. New youth client: no pronoun or consent questions. Remove tests, add one from the full list, log weights.
    page.goto(f'{BASE}/?demo#/client/new')
    expect(page.locator('#pr')).to_have_count(0)
    page.fill('#nm', 'Leo Park'); page.fill('#dob', '2012-04-02')
    page.select_option('#sex', 'male'); page.select_option('#sp', 'baseball')
    page.get_by_role('button', name='Save client').click()
    page.get_by_role('link', name='Start evaluation').click()
    expect(page.get_by_text('consent')).to_have_count(0)
    page.select_option('#who', label='Eddy Paez')
    page.fill('#f0-r', '40'); page.fill('#f0-l', '38')
    # Remove everything except grip.
    while page.locator('#tests [data-remove]').count() > 1:
        page.locator('#tests [data-remove]').nth(1).click()
    expect(page.get_by_role('heading', name=re.compile('Removed from this evaluation'))).to_be_visible()
    # Put one back, then add a test that isn't in the battery.
    page.locator('.removed-row').first.get_by_role('button', name='Add back').click()
    page.locator('#tests [data-remove]').nth(1).click()
    page.select_option('#addt', 'plank')
    page.get_by_role('button', name='Add test').click()
    expect(page.locator('#tests .trow', has_text='Plank')).to_be_visible()
    plank = page.locator('#tests .trow', has_text='Plank')
    plank.locator('input[id^="f"]').first.fill('1:30')
    # Session log.
    page.get_by_role('button', name='+ Add exercise').click()
    page.fill('#le0', 'Goblet squat'); page.fill('#ls0', '3'); page.fill('#lr0', '8'); page.fill('#lw0', '35')
    page.get_by_role('button', name='+ Add exercise').click()
    page.fill('#le1', 'Push-up'); page.fill('#lr1', '12'); page.fill('#lw1', 'BW')
    shot(page, '06-youth-edit')
    page.get_by_role('button', name='Save & write report').click()
    expect(page.get_by_role('heading', name='Review report')).to_be_visible()
    frame = page.frame_locator('#pv')
    expect(frame.get_by_text("Today's Working Weights")).to_be_visible()
    expect(frame.get_by_text('3 × 8 @ 35 lb')).to_be_visible()
    expect(frame.get_by_text('12 @ bodyweight')).to_be_visible()
    expect(frame.locator('.row', has_text='Plank')).to_be_visible()
    shot(page, '06b-youth-report')

    # 4. Older adult: Senior Fitness Test ratings and movement assessment.
    page.goto(f'{BASE}/?demo#/clients')
    page.locator('li', has_text='Robert Hale').get_by_role('link', name='Evaluate').click()
    expect(page.get_by_text('Older adult, 60+')).to_be_visible()
    page.fill('#f2-v', '13')
    expect(page.locator('#band2')).to_contain_text('Within the normal range for men 70–74')
    page.check('[data-flag="shoulder"]')
    expect(page.locator('.removed-row', has_text='30-Second Arm Curl')).to_be_visible()
    expect(page.locator('.removed-row', has_text='Back Scratch')).to_be_visible()
    expect(page.get_by_text('Removed for the flagged areas')).to_be_visible()
    # Movement push and pull stations are removed, not scored.
    expect(page.locator('.station.skipped', has_text='Push')).to_be_visible()
    expect(page.locator('.station.skipped', has_text='Pull')).to_be_visible()
    # Trainer can put a test back.
    page.locator('.removed-row', has_text='Back Scratch').get_by_role('button', name='Add back').click()
    expect(page.locator('#tests .trow', has_text='Back Scratch')).to_be_visible()
    page.uncheck('[data-flag="shoulder"]')
    expect(page.locator('#tests .trow', has_text='30-Second Arm Curl')).to_be_visible()
    shot(page, '07-senior')

    # 4a. Trainer dashboard and the spoken workout log.
    page.goto(f'{BASE}/?demo#/')
    expect(page.get_by_role('heading', name='Eddy’s dashboard')).to_be_visible()
    expect(page.locator('#cl li', has_text='Mila Kostel')).to_contain_text('Last session')
    expect(page.locator('#cl li', has_text='Wendy Alvarez')).to_contain_text('No sessions logged')
    page.fill('#say', 'Session with Wendy today. She did cable rows for 3 sets at 20lbs, 3 sets 20 steps walking lunges with bodyweight')
    page.get_by_role('button', name='Read it').click()
    expect(page.get_by_role('heading', name='Check the session')).to_be_visible()
    expect(page.locator('#wc option:checked')).to_have_text('Wendy Alvarez')
    expect(page.locator('#ex0 option:checked')).to_have_text('Seated cable row')
    expect(page.locator('#ex1 option:checked')).to_have_text('Walking lunge')
    expect(page.locator('#out')).to_contain_text('Seated cable row, set 1: add the reps')
    expect(page.locator('#wsave')).to_be_disabled()
    shot(page, '09-check-session')
    page.fill('[data-s="0:0:reps"]', '12'); page.keyboard.press('Tab')   # fills down to sets 2 and 3
    expect(page.locator('#out')).to_contain_text('Ready to save')
    page.get_by_role('button', name='Save workout').click()
    expect(page.get_by_role('heading', name='Wendy Alvarez')).to_be_visible()
    expect(page.get_by_text('Seated cable row 3 × 12 @ 20 lb')).to_be_visible()
    shot(page, '10-client-workouts')
    # Repeat last workout, change one number, save.
    page.get_by_role('link', name='Log workout').click()
    page.get_by_role('button', name='Repeat last workout').click()
    expect(page.locator('#entries .trow')).to_have_count(2)
    page.fill('[data-s="0:0:weight_lb"]', '25'); page.keyboard.press('Tab')
    page.get_by_role('button', name='Save workout').click()
    expect(page.get_by_role('heading', name=re.compile('Workouts \\(2\\)'))).to_be_visible()
    # A new exercise from the check screen, then the Exercises page.
    page.goto(f'{BASE}/?demo#/')
    page.fill('#say', 'Mila did sled drags 4 rounds of 20 yards')
    page.get_by_role('button', name='Read it').click()
    expect(page.get_by_role('heading', name='Check the session')).to_be_visible()
    if page.locator('#ex0 option:checked').inner_text() != 'Sled push':
        page.select_option('#ex0', '__new')
        page.fill('#nn0', 'Sled drag'); page.select_option('#nk0', 'distance')
        page.get_by_role('button', name='Add to the list').click()
        expect(page.locator('#ex0 option:checked')).to_have_text('Sled drag')
    page.goto(f'{BASE}/?demo#/exercises')
    expect(page.get_by_role('heading', name=re.compile('Distance'))).to_be_visible()
    page.fill('#en', 'Zercher squat'); page.fill('#ea', 'zerchers')
    page.get_by_role('button', name='Save').click()
    expect(page.get_by_text('Zercher squat')).to_be_visible()
    # Partner session with a lift that isn't on the list; the draft survives leaving the page.
    page.goto(f'{BASE}/?demo#/')
    page.fill('#say', 'Mila and Wendy partner session: jefferson curls 3x6 at 95, then kb swings 3 sets of 15 with the 35s')
    page.get_by_role('button', name='Read it').click()
    expect(page.locator('.chip-also')).to_contain_text('Wendy Alvarez')
    expect(page.locator('#ex0 option:checked')).to_have_text('Choose…')
    expect(page.locator('label[for=ex0]')).to_contain_text('jefferson curl')
    page.goto(f'{BASE}/?demo#/')
    expect(page.get_by_text('You have a session that isn’t saved yet')).to_be_visible()
    page.get_by_role('link', name='Continue checking it').click()
    page.select_option('#ex0', '__new')
    expect(page.locator('#nn0')).to_have_value('Jefferson curl')
    page.get_by_role('button', name='Add to the list').click()
    page.get_by_role('button', name='Save workout').click()
    expect(page.get_by_role('heading', name='Mila Kostel')).to_be_visible()
    page.goto(f'{BASE}/?demo#/clients')
    page.locator('li', has_text='Wendy Alvarez').get_by_role('link', name='Open').click()
    expect(page.get_by_text('Jefferson curl 3 × 6 @ 95 lb')).to_be_visible()

    # Last time's numbers under each exercise.
    page.goto(f'{BASE}/?demo#/')
    page.fill('#say', 'Mila goblet squats 3x10 at 40 pounds, then pallof press 3 sets of 10 at 15')
    page.get_by_role('button', name='Read it').click()
    expect(page.locator('#entries .trow').nth(0).locator('.last')).to_contain_text('Last time')
    expect(page.locator('#entries .trow').nth(0).locator('.last')).to_contain_text('Top weight 35 → 40 lb (+5)')
    expect(page.locator('#entries .trow').nth(1).locator('.last')).to_contain_text('First time logging this')
    shot(page, '11-last-time')
    page.get_by_role('button', name='Discard').click()

    # Archive a client and bring them back.
    page.goto(f'{BASE}/?demo#/clients')
    page.locator('li', has_text='Robert Hale').get_by_role('link', name='Open').click()
    page.locator('details.profile summary').click()
    page.once('dialog', lambda d: d.accept())
    page.get_by_role('button', name='Archive client').click()
    expect(page.locator('#cl li', has_text='Robert Hale')).to_have_count(0)
    page.get_by_text('Archived clients (1)').click()
    page.get_by_role('button', name='Restore').click()
    expect(page.locator('#cl li', has_text='Robert Hale')).to_have_count(1)

    # Someone else on this device.
    page.goto(f'{BASE}/?demo#/')
    page.select_option('#me', label='Jordan Reyes')
    expect(page.get_by_role('heading', name='Jordan’s dashboard')).to_be_visible()
    expect(page.get_by_role('heading', name='My clients (0)')).to_be_visible()
    page.select_option('#me', label='Eddy Paez')

    # 4b. Standards lookup and Staff page.
    page.goto(f'{BASE}/?demo#/standards')
    page.fill('#sa', '14'); page.select_option('#ss', 'female')
    expect(page.locator('#tbl')).to_contain_text('Grip Strength')
    expect(page.locator('#tbl')).to_contain_text('105–114 lb')
    shot(page, '07b-standards')
    page.goto(f'{BASE}/?demo#/staff')
    page.fill('#fn', 'Sam Ortiz'); page.fill('#cr', 'CPT'); page.fill('#se', 'sam@totalformfitness.com')
    page.get_by_role('button', name='Save').click()
    expect(page.get_by_text('Sam Ortiz, CPT')).to_be_visible()
    shot(page, '07c-staff')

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

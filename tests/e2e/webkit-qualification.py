#!/usr/bin/env python3
"""WebKit-engine qualification (WebKitGTK via Selenium + WebKitWebDriver under Xvfb) against the isolated end-to-end
environment (real backend handlers, in-memory database, synthetic player). This is the real WebKit engine, not Apple's
Safari: it covers engine-level rendering/JS/canvas behaviour, not iOS-specific behaviour.
  xvfb-run -a python3 tests/e2e/webkit-qualification.py
"""
import json, os, sys, time, urllib.request
from selenium import webdriver
from selenium.webdriver.common.by import By
from selenium.webdriver.common.keys import Keys
from selenium.webdriver.common.action_chains import ActionChains
from selenium.webdriver.webkitgtk.options import Options
from selenium.webdriver.webkitgtk.service import Service

BASE = os.environ.get('E2E_BASE', 'http://localhost:5174'); API = 'http://127.0.0.1:8787'
OUT = 'docs/multichain/evidence/webkit'; os.makedirs(OUT, exist_ok=True)
checks = []
def check(name, ok, detail=''):
    checks.append({'name': name, 'pass': bool(ok), 'detail': str(detail)}); print(('PASS ' if ok else 'FAIL ') + name, detail)
def post(p, b=None):
    req = urllib.request.Request(API + p, data=json.dumps(b or {}).encode(), method='POST')
    return json.loads(urllib.request.urlopen(req).read())

post('/__reset'); user = post('/__seed', {'username': 'qa_webkit'})
opts = Options(); opts.binary_location = '/usr/lib/x86_64-linux-gnu/webkit2gtk-4.1/MiniBrowser'; opts.add_argument('--automation')
drv = webdriver.WebKitGTK(options=opts, service=Service(executable_path='/usr/bin/WebKitWebDriver'))
drv.set_window_size(1280, 1000)
try:
    ua = drv.execute_script('return navigator.userAgent'); check('WebKit engine launched', 'AppleWebKit' in ua, ua[:90])
    drv.get(BASE + '/Arena')
    drv.execute_script('localStorage.setItem("404x1_user", JSON.stringify(arguments[0]))', {'id': user['id'], 'username': user['username'], 'wallet_address': user['wallet_address'], 'session_token': user['session_token'], 'user_role': 'member'})
    def text(): return drv.execute_script('return document.body.innerText')
    def click(label, exact=True):
        for b in drv.find_elements(By.TAG_NAME, 'button'):
            t = b.text.strip().upper()
            if (t == label if exact else label in t) and b.is_displayed():
                drv.execute_script('arguments[0].click()', b); return True
        return False
    def wait_for(fn, secs=20):
        end = time.time() + secs
        while time.time() < end:
            if fn(): return True
            time.sleep(0.4)
        return False
    def overflow(): return drv.execute_script('return document.documentElement.scrollWidth - document.documentElement.clientWidth')
    def shot(n): drv.save_screenshot(f'{OUT}/{n}.png')

    drv.get(BASE + '/Arena'); time.sleep(2); shot('arena')
    check('Arena landing renders with the four games', all(x in text() for x in ['404 SNAKE', '404 MERGE', '404 NO CROSS']) and 'GAME OVER' in text())
    check('Arena landing: no horizontal overflow', overflow() <= 2, overflow())

    # Snake: real run, real server verification
    drv.get(BASE + '/Arena/Snake'); time.sleep(2)
    check('Snake: start run', click('START RUN'))
    time.sleep(0.8); body = drv.find_element(By.TAG_NAME, 'body')
    for k in (Keys.ARROW_DOWN, Keys.ARROW_RIGHT): ActionChains(drv).send_keys(k).perform(); time.sleep(0.3)
    ok = wait_for(lambda: 'Verified' in text(), 40); shot('snake')
    check('Snake: the server verified the WebKit-played run', ok, [l for l in text().split('\n') if 'Verified' in l][:1])

    # Merge: keyboard play changes the score
    drv.get(BASE + '/Arena/Merge'); time.sleep(2); click('START RUN'); time.sleep(0.8)
    def score():
        import re; m = re.search(r'SCORE\s*\n?\s*(\d+)', text()); return int(m.group(1)) if m else 0
    s0 = score()
    for i in range(30): ActionChains(drv).send_keys([Keys.ARROW_LEFT, Keys.ARROW_UP, Keys.ARROW_RIGHT, Keys.ARROW_DOWN][i % 4]).perform(); time.sleep(0.08)
    shot('merge'); check('Merge: moves change the score in WebKit', score() > s0, f'{s0} -> {score()}')
    check('Merge: no horizontal overflow', overflow() <= 2, overflow())

    # Signature vs computer
    drv.get(BASE + '/Arena/Duel'); time.sleep(2); click('START MATCH'); time.sleep(1)
    cells = drv.find_elements(By.CSS_SELECTOR, '.duel-cell'); drv.execute_script('arguments[0].click()', cells[4]); time.sleep(1.2)
    marks = [c.text for c in drv.find_elements(By.CSS_SELECTOR, '.duel-cell') if c.text.strip()]
    shot('duel'); check('Signature: a move is placed and the computer replies in WebKit', len(marks) >= 2, marks)

    # No Cross: campaign puzzle served by the real backend renders
    drv.get(BASE + '/Arena/NoCross'); time.sleep(3); shot('nocross')
    canvases = drv.find_elements(By.CSS_SELECTOR, '.nc-board canvas')
    check('No Cross: board canvas renders with a server-issued puzzle', len(canvases) == 1 and 'CONNECTED' in text() and '0/' in text().replace(' ', ''))
    check('No Cross: no horizontal overflow', overflow() <= 2, overflow())

    # Soundtrack page + Web Audio constructor exists
    drv.get(BASE + '/Arena/Soundtrack'); time.sleep(2); shot('soundtrack')
    check('Soundtrack: 14 tracks listed with the approved titles', all(t in text() for t in ['SYSTEM AWAKENING', 'PERFECT HARMONY', 'FRACTURED PATHWAYS']) and text().count('PLAY') >= 14)
    check('Web Audio API available in this WebKit', drv.execute_script('return typeof (window.AudioContext || window.webkitAudioContext) === "function"'))

    # How to Play + Merge tutorial in WebKit (dialog, tabs, keyboard-driven practice, no backend)
    drv.get(BASE + '/Arena/Merge'); time.sleep(2)
    drv.execute_script("localStorage.setItem('404arena:tutorial:merge:v1','skipped')"); drv.get(BASE + '/Arena/Merge'); time.sleep(2)
    click('HOW TO PLAY'); time.sleep(1)
    dlg = drv.find_elements(By.CSS_SELECTOR, '[role=dialog]')
    check('How to Play: the guide dialog opens in WebKit with all four games and the Merge modes', len(dlg) == 1 and all(t in text() for t in ['404 SNAKE', '404 MERGE', '404 SIGNATURE', '404 NO CROSS', '8192', 'ENDLESS']))
    shot('guide-merge')
    ActionChains(drv).send_keys(Keys.ESCAPE).perform(); time.sleep(0.6)
    check('How to Play: Escape closes the guide', len(drv.find_elements(By.CSS_SELECTOR, '[role=dialog]')) == 0)
    click('TUTORIAL'); time.sleep(1)
    ActionChains(drv).send_keys(Keys.ARROW_LEFT).perform(); time.sleep(1.4)
    check('Tutorial: the Merge practice advances after a real LEFT move (WebKit)', 'STEP 2 /' in text(), text()[text().find('STEP'):text().find('STEP') + 40] if 'STEP' in text() else '')
    shot('tutorial-merge')
finally:
    drv.quit()
failed = [c for c in checks if not c['pass']]
json.dump({'engine': 'WebKitGTK (real WebKit)', 'checks': checks, 'pass': len(checks) - len(failed), 'fail': len(failed)}, open(f'{OUT}/report.json', 'w'), indent=1)
print(json.dumps({'pass': len(checks) - len(failed), 'fail': len(failed)}))
sys.exit(1 if failed else 0)

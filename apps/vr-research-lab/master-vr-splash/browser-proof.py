"""Owner browser proof. Start node preview.mjs before running, install Playwright/Chromium locally."""
import os
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    kwargs = {'headless': True}
    if os.environ.get('CHROMIUM_EXECUTABLE'):
        kwargs['executable_path'] = os.environ['CHROMIUM_EXECUTABLE']
    browser = p.chromium.launch(**kwargs)
    page = browser.new_page(viewport={'width': 1440, 'height': 960})
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.goto('http://127.0.0.1:4179/')
    page.wait_for_selector('#open-starfield')
    assert page.locator('h1').inner_text() == 'Master VR Splash'
    page.locator('#open-starfield').click()
    assert page.locator('h1').inner_text() == 'Starfield VR'
    assert page.locator('#handoff').is_disabled()
    page.keyboard.press('Escape')
    assert page.locator('#open-starfield').evaluate('(n)=>n===document.activeElement')
    page.keyboard.press('ArrowRight')
    assert page.locator('#open-rdr2').evaluate('(n)=>n===document.activeElement')
    page.keyboard.press('Enter')
    assert page.locator('h1').inner_text() == 'RDR2 VR'
    assert page.get_by_text('Vulkan image tracking', exact=True).is_visible()
    page.keyboard.press('Escape')
    page.set_viewport_size({'width': 390, 'height': 844})
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
    assert not errors, errors
    browser.close()
    print('Desktop/mobile master and daughter navigation, focus, controls and no errors: PASS')

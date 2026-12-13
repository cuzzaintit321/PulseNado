"""Optional integration test with Playwright and Chromium."""
from pathlib import Path
import shutil
from playwright.sync_api import sync_playwright
from collector import Monitor


def smoke():
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=shutil.which('chromium'))
        page = browser.new_page(viewport={'width': 1070, 'height': 755})
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.on('console', lambda msg: print(msg.text) if msg.type=='error' else None)
        page.add_init_script('window.calls=[];window.webkit={messageHandlers:{pulse:{postMessage:x=>calls.push(JSON.parse(x))}}}')
        page.goto(Path('index.html').resolve().as_uri())
        sample = Monitor().sample()
        page.evaluate('d=>update(d)',sample)
        assert page.inner_text('#host') == sample['host']
        assert page.locator('#cores canvas').count()==len(sample['cores'])
        page.click('#pause')
        page.evaluate('d=>update(d)',dict(sample,host='test'))
        assert page.inner_text('#host')==sample['host']
        page.click('#pause')
        assert page.inner_text('#host')=='test'
        page.click('text=Processes')
        page.fill('#search','impossible-name-abcdefg')
        assert not page.locator('tbody tr').count()
        page.fill('#search','')
        page.locator('tbody button').first.click()
        page.click('#back')
        page.click('text=Storage')
        assert page.locator('#drives article').count()
        page.click('text=Sensors')
        page.click('#hosts')
        page.fill('#target','yeet')
        page.click('#connect')
        assert page.evaluate('calls.at(-1).host')=='yeet'
        page.evaluate('d=>update(d)',sample)
        page.click('text=Processes')
        assert not page.locator('tbody button').count()
        page.click('text=Overview')
        page.click('#colors')
        page.select_option('#period','300')
        assert not errors,errors
        browser.close()


if __name__=='__main__':
    smoke()

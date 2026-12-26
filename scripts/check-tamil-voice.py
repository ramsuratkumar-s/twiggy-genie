import asyncio, re
from playwright.async_api import async_playwright, expect
B="http://localhost:8080/"
STUB="""window.SpeechRecognition = window.webkitSpeechRecognition = class {
  start(){ window.__lang=this.lang; setTimeout(()=>{ this.onresult({results:[[{transcript:'இருவருக்கு தோசை'}]]}); this.onend(); },50) }
  stop(){} };"""
NOAPI="""delete window.SpeechRecognition; delete window.webkitSpeechRecognition;
Object.defineProperty(window,'SpeechRecognition',{value:undefined}); Object.defineProperty(window,'webkitSpeechRecognition',{value:undefined});
delete window.speechSynthesis; delete Window.prototype.speechSynthesis;"""
async def wide(page, name):
    w = await page.evaluate("document.documentElement.scrollWidth")
    bad = await page.evaluate("""[...document.querySelectorAll('button,select,h1,h2,h3,p,li,span')].filter(e=>e.offsetParent&&!e.closest('.overflow-x-auto')&&e.getBoundingClientRect().width>0&&(e.getBoundingClientRect().right>391||e.getBoundingClientRect().left<-1)).map(e=>e.textContent.slice(0,30)).slice(0,5)""")
    await page.screenshot(path="/tmp/"+name+".png")
    print(name,"scrollWidth",w,"offscreen",bad)
async def main():
    async with async_playwright() as p:
        br=await p.chromium.launch()
        ctx=await br.new_context(viewport={"width":390,"height":844}); await ctx.add_init_script(STUB)
        page=await ctx.new_page(); errors=[]; posts=[]
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.on("request", lambda r: posts.append(r.url) if r.method=="POST" and "/api/chat" in r.url else None)
        await page.goto(B)
        await expect(page.get_by_role("heading", name="Say what you’re craving.")).to_be_visible()
        print("default English: ok")
        sel=page.get_by_test_id("language-select")
        await expect(sel).to_be_visible()
        async def pick():
            await sel.select_option("ta")
            await expect(page.get_by_role("button", name="ஆர்டர் தொடங்கு")).to_be_visible(timeout=2000)
        await pick()
        await wide(page,"1-welcome-ta")
        await page.get_by_role("button", name="ஆர்டர் தொடங்கு").click()
        await expect(page.get_by_role("heading", name="என்ன வேண்டும்?")).to_be_visible()
        await expect(page.get_by_role("button", name=re.compile(r"^Add ")).first).to_be_visible()
        await wide(page,"2-home-ta")
        await page.reload()
        await expect(page.get_by_role("heading", name="என்ன வேண்டும்?")).to_be_visible()
        print("language and guest session kept after reload: ok")
        await page.get_by_role("button", name=re.compile(r"^Add ")).first.click()
        nav=page.get_by_role("navigation", name="Sections")
        await expect(nav.get_by_role("button", name=re.compile("1"))).to_be_visible()
        await nav.get_by_role("button").nth(2).click()
        review=page.get_by_role("button", name="ஆர்டரைப் பார்")
        await expect(review).to_be_visible(); await wide(page,"3-cart-ta")
        await review.click()
        dlg=page.get_by_role("dialog"); await expect(dlg.get_by_role("button", name="ஆர்டர் செய்", exact=True)).to_be_visible()
        await wide(page,"4-confirm-ta")
        await dlg.get_by_role("button", name="ஆர்டர் செய்", exact=True).click()
        await expect(page.get_by_role("button", name="ஆர்டரை ரத்து செய்").first).to_be_visible(); await wide(page,"5-tracker-ta")
        await nav.get_by_role("button").nth(1).click()
        await page.get_by_role("button", name="உங்கள் ஆர்டரைச் சொல்லுங்கள்").or_(page.locator("form button").first).first.click()
        box=page.get_by_role("textbox").filter(visible=True).last
        await expect(box).to_have_value("இருவருக்கு தோசை")
        await box.fill("இருவருக்கு மசாலா தோசை")
        await expect(box).to_have_value("இருவருக்கு மசாலா தோசை")
        print("mic (STUBBED recogniser): editable draft, lang", await page.evaluate("window.__lang"), "chat posts:", len(posts))
        await wide(page,"6-genie-ta")
        print("page errors", errors)
        c2=await br.new_context(viewport={"width":390,"height":844}); await c2.add_init_script(NOAPI)
        q=await c2.new_page(); await q.goto(B)
        await q.get_by_role("button", name="Start ordering").click()
        await q.get_by_role("navigation", name="Sections").get_by_role("button", name="Genie").click()
        await q.get_by_role("button", name="Speak your order").click()
        await expect(q.get_by_test_id("voice-notice")).to_contain_text("Voice input is not available")
        await q.get_by_role("button", name="Read replies aloud").click()
        await expect(q.get_by_test_id("voice-notice")).to_contain_text("cannot read replies aloud")
        print("unsupported mic and read-aloud fallbacks: ok")
        await br.close()
asyncio.run(main())

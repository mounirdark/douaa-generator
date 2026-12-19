const assert = require('node:assert/strict');
const fs = require('node:fs');
const {chromium} = require('playwright');
const {default: AxeBuilder} = require('@axe-core/playwright');
const database = JSON.parse(fs.readFileSync('data/duas.json', 'utf8'));
const base = process.env.SITE_URL || 'http://127.0.0.1:8000';
// Invocations displayed before phase 2: protect against silent additions or omissions.
const originalSelections = {
  "mariage": [
    "musa_28_24",
    "quran_25_74",
    "linvocation_complete_de_listikhara",
    "akhirah_2_201",
    "demander_laffection_la_misericorde_et_la_serenite",
    "demander_a_allah_dameliorer_toute_sa_situation",
    "guidance_3_8",
    "quran_3_38",
    "quran_21_89",
    "linvocation_de_benediction_pour_les_maries",
    "prophetic_guidance_piety_chastity"
  ],
  "rizq": [
    "musa_28_24",
    "halal_sufficiency",
    "beneficial_rizq",
    "quran_2_286_burden",
    "quran_3_147_steadfastness",
    "quran_18_10_right_guidance",
    "prophetic_religion_world_hereafter",
    "prophetic_guidance_piety_chastity",
    "prophetic_all_good",
    "prophetic_refuge_poverty"
  ],
  "travail": [
    "musa_28_24",
    "musa_ease_20_25_28",
    "halal_sufficiency",
    "beneficial_rizq",
    "quran_3_147_steadfastness",
    "quran_18_10_right_guidance",
    "prophetic_religion_world_hereafter",
    "prophetic_guidance_piety_chastity",
    "prophetic_help_worship",
    "prophetic_refuge_wrongdoing",
    "prophetic_all_good",
    "prophetic_bad_character_refuge",
    "prophetic_refuge_poverty",
    "prophetic_useless_knowledge"
  ],
  "guerison": [
    "ayyub_21_83",
    "healing_prophetic",
    "quran_2_286_burden",
    "prophetic_distress_tawhid",
    "prophetic_distress_allah_rabbi",
    "prophetic_calamity_reward",
    "prophetic_healing_ruqya",
    "prophetic_healing_seven_times",
    "prophetic_refuge_poverty",
    "prophetic_refuge_severe_trial"
  ],
  "tristesse": [
    "debt_anxiety",
    "ayyub_21_83",
    "yunus_21_87",
    "quran_2_286_burden",
    "prophetic_wronged_self",
    "prophetic_distress_tawhid",
    "prophetic_distress_allah_rabbi",
    "prophetic_calamity_reward",
    "prophetic_deceased_reward",
    "prophetic_refuge_severe_trial"
  ]
};
(async () => {
  const browser = await chromium.launch({executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'});
  try {
    const context = await browser.newContext({viewport:{width:390,height:844}, permissions:['clipboard-read','clipboard-write']});
    await context.route('**/analytics.*', route => route.fulfill({body:''}));
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    for (const [slug, ids] of Object.entries(originalSelections)) {
      await page.goto(`${base}/themes/${slug}/`);
      const cards = page.locator('.theme-dua-card');
      assert.equal(await cards.count(), ids.length, slug);
      for (const id of ids) {
        const dua = database.duas.find(dua => dua.id === id);
        const card = page.locator(`#invocation-${id.replaceAll('_','-')}`);
        assert.equal(await card.count(),1,`${slug}: ${id}`);
        assert.notEqual((await card.locator('h4').innerText()).trim(),'Invocation');
        assert.equal(await card.locator('[lang="ar"]').textContent(),dua.arabic);
        assert.equal(await card.locator('.theme-dua-transliteration').textContent(),`Phonétique : ${dua.transliteration}`);
        assert.equal(await card.locator('.theme-dua-french').textContent(),`Traduction : ${dua.french}`);
        assert.equal(await card.locator('.theme-dua-source').first().textContent(),`Source : ${dua.source}`);
        if(dua.referenceDetails) assert((await card.innerText()).includes(dua.referenceDetails));
        assert.equal(await card.locator('[data-copy]').getAttribute('data-copy'),[dua.arabic,dua.transliteration,dua.french,dua.source].filter(Boolean).join('\n\n'));
      }
      assert.deepEqual(await page.evaluate(() => {
        const ids=[...document.querySelectorAll('[id]')].map(e=>e.id);
        return ids.filter((id,i)=>ids.indexOf(id)!==i);
      }),[],`${slug}: duplicate anchors`);
      assert(await page.locator('#themeGeneratorLink').isVisible());
      assert.equal(await page.locator('#themeGeneratorLink').getAttribute('href'),'/');
      const firstY=await cards.first().evaluate(e=>e.getBoundingClientRect().top+scrollY);
      const notesY=await page.locator('#reperes-lecture').evaluate(e=>e.getBoundingClientRect().top+scrollY);
      assert(firstY < notesY);
      await page.locator('.copy-dua-button').first().click();
      assert.equal(await page.evaluate(() => navigator.clipboard.readText()),await cards.first().locator('[data-copy]').getAttribute('data-copy'));
      for (const width of [360,390,1280]) {
        await page.setViewportSize({width,height:844});
        assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,`${slug}: overflow ${width}`);
        if(width!==390) {
          const result=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21aa']).analyze();
          assert.deepEqual(result.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>n.target)})),[],`${slug}: accessibility ${width}`);
        }
      }
      console.log(`PASS ${slug}: ${ids.length} original invocations, source texts, copy, unique anchors, mobile and accessibility; first card at ${Math.round(firstY)}px.`);
      await page.setViewportSize({width:390,height:844});
    }
    await page.goto(`${base}/theme/?id=travail`);
    await page.locator('#invocation-musa-28-24').waitFor({state:'visible'});
    assert.equal(await page.locator('.theme-dua-card').count(),originalSelections.travail.length);
    assert.deepEqual(errors,[]);
  } finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exitCode=1;});

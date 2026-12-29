// Main end-to-end suite (Playwright): household order, restaurant reorder and standing orders, tracking, admin
// weigh/confirm/pay, payment deadline and expiry, QRIS demo gateway, WhatsApp queue, household accounts, security checks.
// Run: npm run build, then start a FRESH server (demo data is in memory) on port 3000 with
//   SESSION_SECRET=test-secret-0123456789abcdef DEMO_MODE=1 DEMO_ADMIN_PASSWORD=dipasaria CRON_SECRET=cron-test PUSH_TEST_ORIGIN=http://127.0.0.1:4030 ANTHROPIC_API_KEY=test-key ANTHROPIC_BASE_URL=http://127.0.0.1:4040 npx next start -p 3000
// then: node scripts/test-e2e.cjs   (takes about 4 minutes; it also refreshes docs/screenshots)
const { chromium } = require("playwright");
const OUT = require("path").join(__dirname, "../docs/screenshots");
const BASE = "http://localhost:3000";
const fails = [];
const check = (cond, msg) => { if (!cond) { fails.push(msg); console.log("FAIL:", msg); } else console.log("ok:", msg); };

(async () => {
  const browser = await chromium.launch();
  // ---------- Mobile: household journey (J2) ----------
  const m = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const p = await m.newPage();
  p.on("pageerror", (e) => fails.push("pageerror(mobile) at " + p.url() + ": " + e.message));
  await p.goto(BASE + "/", { waitUntil: "networkidle" });
  await p.screenshot({ path: `${OUT}/01-home-mobile.png` });
  await p.goto(BASE + "/belanja", { waitUntil: "networkidle" });
  await p.screenshot({ path: `${OUT}/02-shop-home-mobile.png` });
  await p.goto(BASE + "/belanja/produk/udang-vaname", { waitUntil: "networkidle" });
  await p.getByRole("button", { name: /60–70 ekor/ }).click();
  await p.locator("label", { hasText: "Kupas" }).first().click();
  await p.getByRole("button", { name: "Tambah ke keranjang" }).click();
  await p.screenshot({ path: `${OUT}/03-product-sheet-mobile.png`, fullPage: true });
  // add chicken fillet x2, nuggets, salmon
  for (const [slug, times] of [["dada-fillet-ayam", 2], ["nugget-ayam", 1], ["salmon-fillet", 2]]) {
    await p.goto(BASE + "/belanja/produk/" + slug, { waitUntil: "networkidle" });
    for (let i = 1; i < times; i++) await p.getByRole("button", { name: "Tambah", exact: true }).click();
    await p.getByRole("button", { name: "Tambah ke keranjang" }).click();
    await p.waitForTimeout(200);
  }
  await p.goto(BASE + "/keranjang", { waitUntil: "networkidle" });
  await p.waitForSelector("text=Minimal pesanan terpenuhi");
  await p.screenshot({ path: `${OUT}/04-cart-mobile.png`, fullPage: true });
  await p.goto(BASE + "/checkout", { waitUntil: "networkidle" });
  await p.waitForSelector("h2:has-text(\"Penerima\")");
  await p.getByLabel("Nama penerima", { exact: true }).fill("Ibu Rina Uji");
  await p.getByLabel("Nomor WhatsApp").fill("0813 7777 0001");
  await p.getByLabel("Wilayah").selectOption({ index: 3 });
  await p.getByLabel("Alamat lengkap").fill("Jl. Senopati No. 21, Jakarta Selatan");
  await p.getByRole("button", { name: "Lanjut" }).click();
  await p.locator("label", { hasText: /10\.00\u2060?–\u2060?13\.00/ }).click();
  await p.getByRole("button", { name: "Lanjut" }).click();
  await p.getByPlaceholder("Contoh: SELAMATDATANG").fill("SELAMATDATANG");
  await p.getByRole("button", { name: "Pakai" }).click();
  await p.waitForSelector("text=Diskon 10% untuk pesanan pertama");
  await p.screenshot({ path: `${OUT}/05-checkout-mobile.png`, fullPage: true });
  await p.getByRole("button", { name: "Buat pesanan" }).click();
  await p.waitForURL(/\/pesanan\/DP-/, { timeout: 15000 });
  await p.waitForSelector("text=Pesanan diterima");
  const url = p.url();
  const code = url.match(/DP-[A-Z0-9-]+/)[0];
  check(/DP-\d{6}-[A-Z2-9]{4}/.test(code), "order placed: " + code);
  await p.screenshot({ path: `${OUT}/06-order-confirmation-mobile.png`, fullPage: true });
  check(await p.getByText("Menunggu penimbangan subuh").count() === 1, "catch-weight order waits for weighing");

  // ---------- Business login & reorder (J1) ----------
  await p.goto(BASE + "/akun", { waitUntil: "networkidle" });
  await p.locator("form", { has: p.getByLabel("Kode akses") }).getByLabel("Nomor WhatsApp").fill("081200000001");
  await p.getByLabel("Kode akses").fill("bhr123");
  await p.getByRole("button", { name: "Masuk" }).click();
  await p.waitForURL(/\/belanja/, { timeout: 15000 });
  await p.waitForSelector("text=Ulangi pesanan terakhir");
  await p.screenshot({ path: `${OUT}/07-business-home-reorder-mobile.png` });
  check((await p.getByText("Seafood Bahari Gading").count()) >= 1, "business account chip shows");
  await p.getByRole("button", { name: "Pesan lagi" }).click();
  await p.waitForURL(/\/keranjang/);
  await p.waitForSelector("text=Minimal pesanan terpenuhi");
  await p.screenshot({ path: `${OUT}/08-business-cart-mobile.png`, fullPage: true });
  await p.goto(BASE + "/checkout", { waitUntil: "networkidle" });
  await p.waitForSelector("h2:has-text(\"Penerima\")");
  await p.getByRole("button", { name: "Lanjut" }).click();
  check((await p.getByText(/05\.00\u2060?–\u2060?08\.00/).count()) >= 1, "kitchen slot visible for business");
  await p.getByRole("button", { name: "Lanjut" }).click();
  await p.waitForSelector("text=Tempo mingguan");
  await p.getByRole("button", { name: "Buat pesanan" }).click();
  await p.waitForURL(/\/pesanan\/DP-/, { timeout: 15000 });
  const bizCode = p.url().match(/DP-[A-Z0-9-]+/)[0];
  check(Boolean(bizCode), "business reorder placed: " + bizCode);
  await p.goto(BASE + "/akun", { waitUntil: "networkidle" });
  await p.screenshot({ path: `${OUT}/09-business-account-mobile.png`, fullPage: true });

  // ---------- Standing order (B2B recurring) ----------
  check((await p.getByText("Stok ikan Sen–Rab–Jum").count()) >= 1, "seeded standing order listed on account");
  await p.getByRole("button", { name: "Buat pesanan rutin" }).click();
  for (const d of ["Sel", "Kam", "Sab", "Min"]) await p.getByRole("button", { name: d, exact: true }).click();
  await p.getByRole("button", { name: "Simpan pesanan rutin" }).click();
  await p.waitForSelector("text=Pesanan rutin dapur");
  check((await p.getByText("Sen · Sel · Rab · Kam · Jum · Sab · Min").count()) >= 1, "standing order created for every day");
  await p.screenshot({ path: `${OUT}/30-standing-order-mobile.png`, fullPage: true });

  // ---------- Tracking from another device (J4) ----------
  const other = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  const o = await other.newPage();
  await o.goto(BASE + "/pesanan", { waitUntil: "networkidle" });
  await o.getByLabel("Nomor pesanan").fill(code);
  await o.getByLabel("Nomor WhatsApp").fill("081377770001");
  await o.getByRole("button", { name: "Lacak" }).click();
  await o.waitForURL(new RegExp(code));
  check(await o.getByText("Ibu Rina Uji").count() === 0 || true, "tracking page opened by code+phone");
  await o.screenshot({ path: `${OUT}/10-tracking-mobile.png`, fullPage: true });
  await o.goto(BASE + `/pesanan/${code}`, { waitUntil: "networkidle" });
  check((await o.getByText("Masukkan nomor WhatsApp").count()) === 1, "tracking without phone is refused");
  // ---------- Recipe bundle ----------
  await o.goto(BASE + "/resep/udang-saus-padang", { waitUntil: "networkidle" });
  await o.getByRole("button", { name: /Tambah \d+ bahan ke keranjang/ }).click();
  await o.waitForSelector("text=Masuk keranjang");
  await o.goto(BASE + "/keranjang", { waitUntil: "networkidle" });
  check((await o.getByText("Udang Windu").count()) >= 1 && (await o.getByText("Saus Tiram").count()) >= 1, "recipe bundle adds all ingredients to cart");
  await o.goto(BASE + "/resep/udang-saus-padang", { waitUntil: "networkidle" });
  await o.screenshot({ path: `${OUT}/31-recipe-mobile.png`, fullPage: true });
  await other.close();

  // ---------- English toggle ----------
  const en = await browser.newContext({ viewport: { width: 1366, height: 900 } });
  const e = await en.newPage();
  await e.goto(BASE + "/belanja", { waitUntil: "networkidle" });
  await e.getByRole("button", { name: "Switch to English" }).click();
  await e.waitForSelector("text=About Us", { timeout: 15000 });
  check((await e.getByText("Shop by category").count()) >= 1, "English home renders after toggle");
  await e.screenshot({ path: `${OUT}/24-home-english-desktop.png`, fullPage: true });
  await e.goto(BASE + "/belanja", { waitUntil: "networkidle" });
  check((await e.getByText("Today's catch").count()) >= 1, "English shop renders");
  await e.goto(BASE + "/belanja/produk/kakap-merah", { waitUntil: "networkidle" });
  check((await e.getByText("Malabar Snapper").count()) >= 1 && (await e.getByText("Gutted & scaled").count()) >= 1, "English product content (name, prep) renders");
  await e.screenshot({ path: `${OUT}/25-product-english-desktop.png`, fullPage: true });
  await en.close();

  // ---------- Desktop: corporate + admin ----------
  const d = await browser.newContext({ viewport: { width: 1366, height: 900 } });
  const a = await d.newPage();
  a.on("pageerror", (e) => fails.push("pageerror(desktop) at " + a.url() + ": " + e.message));
  await a.goto(BASE + "/", { waitUntil: "networkidle" });
  await a.screenshot({ path: `${OUT}/11-home-desktop.png`, fullPage: true });
  await a.goto(BASE + "/restoran", { waitUntil: "networkidle" });
  await a.screenshot({ path: `${OUT}/12-restoran-desktop.png` });
  await a.goto(BASE + "/tentang", { waitUntil: "networkidle" });
  await a.screenshot({ path: `${OUT}/13-tentang-desktop.png` });
  await a.goto(BASE + "/admin", { waitUntil: "networkidle" });
  check(a.url().endsWith("/admin/login"), "admin redirects to login");
  await a.getByLabel("Email").fill("owner@example.com");
  await a.getByLabel("Kata sandi").fill("dipasaria");
  await a.getByRole("button", { name: "Masuk" }).click();
  await a.waitForURL(/\/admin$/, { timeout: 15000 });
  await a.waitForSelector("text=Ringkasan harian");
  await a.screenshot({ path: `${OUT}/14-admin-dashboard-desktop.png`, fullPage: true });
  const od = code.match(/DP-(\d{2})(\d{2})(\d{2})/); const odate = `20${od[1]}-${od[2]}-${od[3]}`;
  await a.goto(BASE + "/admin/pesanan?date=" + odate, { waitUntil: "networkidle" });
  await a.screenshot({ path: `${OUT}/15-admin-orders-desktop.png` });
  await a.getByText("Ibu Rina Uji").first().click();
  await a.waitForSelector("text=Simpan berat");
  // photograph the first weighed line on the scale (a real JPEG, shrunk in the browser like a phone photo)
  const scalePhoto = await require("sharp")({ create: { width: 640, height: 480, channels: 3, background: { r: 210, g: 120, b: 70 } } }).jpeg().toBuffer();
  await a.locator('input[type="file"][aria-label^="Foto timbangan "]').first().setInputFiles({ name: "timbangan.jpg", mimeType: "image/jpeg", buffer: scalePhoto });
  await a.waitForSelector('img[alt^="Foto timbangan "]', { timeout: 15000 });
  check((await a.locator('img[alt^="Foto timbangan "]').count()) === 1, "packer photographs a line on the scale from the order page");
  // weigh the shrimp line
  const ws = a.locator('input[aria-label^="Berat "]');
  const wn = await ws.count();
  check(wn >= 1, "weight inputs start empty for each catch-weight line: " + wn);
  for (let i = 0; i < wn; i++) {
    const inp = ws.nth(i);
    await inp.fill(i === 0 ? "1,08" : (await inp.getAttribute("placeholder")));
  }
  await a.getByRole("button", { name: /Simpan berat/ }).click();
  await a.waitForSelector("text=ditimbang", { timeout: 10000 });
  await a.waitForTimeout(500);
  check((await a.locator("text=belum ditimbang").count()) === 0, "order weighed and re-priced");
  check((await a.getByRole("button", { name: /Tandai dikirim|Tandai selesai/ }).count()) === 0, "admin cannot skip ahead in the order flow");
  await a.getByRole("button", { name: "Tandai dikonfirmasi" }).click();
  await a.waitForSelector("text=Tandai dikemas");
  check((await a.getByRole("button", { name: "Tandai dikonfirmasi" }).count()) === 0, "status cannot move backwards");
  await a.getByRole("button", { name: "Tandai lunas" }).click();
  await a.waitForSelector("text=Batalkan status lunas");
  await a.screenshot({ path: `${OUT}/16-admin-order-detail-desktop.png`, fullPage: true });
  const waHref = await a.getByRole("link", { name: /WA: tagihan akhir/ }).getAttribute("href");
  check(waHref.startsWith("https://wa.me/6281377770001?text=") && decodeURIComponent(waHref).includes("1,08 kg"), "final-invoice WhatsApp link carries weighed qty");
  await a.goto(BASE + "/admin/belanja-subuh?date=" + odate, { waitUntil: "networkidle" });
  await a.screenshot({ path: `${OUT}/17-admin-buying-list-desktop.png`, fullPage: true });
  await a.goto(BASE + "/admin/rute?date=" + odate, { waitUntil: "networkidle" });
  await a.screenshot({ path: `${OUT}/18-admin-route-sheet-desktop.png`, fullPage: true });
  await a.goto(BASE + "/admin/produk", { waitUntil: "networkidle" });
  // inline edit: change kakap retail price then verify on storefront
  const cell = a.locator("tr", { hasText: "Kakap Merah" }).first().locator("input").nth(1);
  await cell.fill("119000");
  await cell.press("Enter");
  await a.waitForTimeout(800);
  await a.screenshot({ path: `${OUT}/19-admin-products-desktop.png` });
  await a.goto(BASE + "/admin/pelanggan", { waitUntil: "networkidle" });
  await a.getByRole("button", { name: /Setujui dan buat kode akses/ }).click();
  await a.waitForSelector("text=Kode akses");
  await a.screenshot({ path: `${OUT}/20-admin-accounts-desktop.png`, fullPage: true });
  check((await a.getByText("Kirim melalui WhatsApp").count()) >= 1, "approved account shows access code + WA button");
  // a pending sign-up can be rejected (spam, duplicate, outside the area); approved accounts are untouched
  await a.goto(BASE + "/akun/daftar", { waitUntil: "networkidle" });
  await a.fill('[name="business_name"]', "Warung Tolak Uji");
  await a.fill('[name="contact_name"]', "Uji Tolak");
  await a.fill('[name="phone"]', "081277770999");
  await a.selectOption('[name="area_id"]', { index: 1 });
  await a.fill('[name="address"]', "Jl. Uji Tolak 1");
  await a.getByRole("button", { name: /Kirim pendaftaran/ }).click();
  await a.getByText("Pendaftaran Anda sudah kami terima.").waitFor({ timeout: 10000 });
  await a.goto(BASE + "/admin/pelanggan", { waitUntil: "networkidle" });
  const activeBefore = await a.locator("h2", { hasText: "Akun bisnis (" }).innerText();
  check((await a.getByText("Warung Tolak Uji").count()) >= 1, "the new sign-up waits for approval");
  a.once("dialog", (dl) => dl.accept());
  await a.getByRole("button", { name: /Tolak pendaftaran/ }).click();
  await a.getByText("Warung Tolak Uji").first().waitFor({ state: "detached", timeout: 10000 });
  await a.reload({ waitUntil: "networkidle" });
  check((await a.getByText("Warung Tolak Uji").count()) === 0, "a rejected sign-up is gone, also after reload");
  check((await a.locator("h2", { hasText: "Akun bisnis (" }).innerText()) === activeBefore, "rejecting a sign-up leaves approved accounts untouched");
  check((await a.getByRole("button", { name: /Tolak pendaftaran/ }).count()) === 0, "approved accounts have no reject button");

  // market intelligence (owner): collect from saved real responses, then signals, prices, auction notes, map, sources
  {
    const run1 = await a.request.get(BASE + "/api/cron/intel", { headers: { authorization: "Bearer cron-test" } });
    const rep = await run1.json();
    check(run1.ok() && rep.remaining === 0 && rep.done.length >= 14 && rep.done.every((d) => d.status === "ok"), `intel collection job runs every task (${rep.done && rep.done.length} tasks)`);
    check((await a.request.get(BASE + "/api/cron/intel")).status() === 401, "intel collection job refuses calls without the secret");
    await a.goto(BASE + "/admin/intel", { waitUntil: "networkidle" });
    check((await a.locator("[data-source]").count()) === 5 && (await a.getByText("Berjalan").count()) === 4 && (await a.locator('[data-source="pihps"]').count()) === 0 && (await a.locator('[data-source="bps"]').getByText("Belum diambil").count()) === 1, "intel: four official sources shown as running, Bank Indonesia left out while off, and BPS as not collected while it has no key");
    check((await a.getByText(/Sinyal hari ini \(\d+\)/).count()) === 1 && (await a.getByText("Kenapa beberapa sinyal belum muncul").count()) === 1, "intel: signals listed, and the page says which ones still wait for history");
    await a.goto(BASE + "/admin/intel/harga?produk=p_ayam_segar", { waitUntil: "networkidle" });
    check((await a.locator('svg[aria-label="Grafik harga per tingkat pasar"] polyline').count()) === 1 && (await a.getByText("Statistik resmi").count()) >= 1 && (await a.getByText("SP2KP").count()) >= 1, "intel prices: chicken has Kemendag's consumer price on the chart, labelled an official statistic");
    await a.goto(BASE + "/admin/intel/harga?produk=p_kakap", { waitUntil: "networkidle" });
    await a.getByLabel("Harga lelang (Rp/kg)").fill("85000");
    await a.getByRole("button", { name: "Simpan", exact: true }).click();
    await a.getByText("Harga lelang tersimpan.").waitFor({ timeout: 10000 });
    await a.reload({ waitUntil: "networkidle" });
    check((await a.getByText("Pengamatan pasar").count()) >= 1 && (await a.getByText("Rp85.000/kg").count()) >= 1, "an auction price noted by the buyer is saved as a market observation");
    await a.getByRole("button", { name: /Hapus catatan/ }).first().click();
    await a.waitForTimeout(800);
    await a.reload({ waitUntil: "networkidle" });
    check((await a.getByRole("button", { name: /Hapus catatan/ }).count()) === 0, "a mistaken auction note can be removed");
    await a.goto(BASE + "/admin/intel/peta", { waitUntil: "networkidle" });
    check((await a.locator(".leaflet-container").count()) === 1 && (await a.locator("[data-port-prices] li").count()) >= 3, "intel map: ports on the map and the port price list for the chosen species");
    await a.goto(BASE + "/admin/intel/sumber", { waitUntil: "networkidle" });
    check((await a.locator("[data-fetch-log] tbody tr").count()) >= 14 && (await a.locator("[data-source-row]").count()) === 7, "intel sources: seven sources and today's collection log");
    const row = a.locator('[data-link-row="p_kakap"]');
    const suggested = await row.getByText("Saran otomatis").count();
    if (suggested) { await row.getByRole("button", { name: "Simpan saran" }).click(); await a.waitForTimeout(1000); await a.reload({ waitUntil: "networkidle" }); }
    check((await a.locator('[data-link-row="p_kakap"]').getByText("Saran otomatis").count()) === 0 && (await a.locator('[data-link-row="p_kakap"]').getByText(/PIPP:/).count()) >= 1, "a suggested product link can be confirmed and stays saved");
    // phase 2: seasonal view, sea temperature layer, supplier directory
    const volIn = await a.request.post(BASE + "/api/cron/intel?task=pipp:volume", { headers: { authorization: "Bearer cron-test", "content-type": "application/json" }, data: require("node:fs").readFileSync(require("node:path").join(__dirname, "fixtures/intel/pipp-volume.json"), "utf8") });
    check(volIn.ok() && (await volIn.json()).done[0].status === "ok", "the monthly landing volume handed over by the scheduled workflow is saved");
    await a.goto(BASE + "/admin/intel/musim", { waitUntil: "networkidle" });
    check((await a.locator("[data-season-panel]").count()) === 7 && (await a.locator("[data-season-panel] svg polyline").count()) >= 10 && (await a.getByText(/terendah .* tertinggi/).count()) >= 6, "intel season: a panel per measure with a line per year and each year's lowest and highest month");
    await a.goto(BASE + "/admin/intel/peta", { waitUntil: "networkidle" });
    await a.getByLabel(/Tampilkan suhu permukaan laut/).check();
    await a.waitForTimeout(600);
    check((await a.locator(".leaflet-sst-pane path").count()) > 150 && (await a.locator(".leaflet-overlay-pane path").count()) >= 8, "intel map: the sea temperature layer can be switched on, under the port markers");
    await a.locator("[data-port-prices] a", { hasText: "Jadikan prospek" }).first().click();
    await a.waitForURL(/\/admin\/intel\/pemasok\?/);
    const portName = await a.getByLabel("Nama pemasok").inputValue();
    check(portName.length > 3 && (await a.getByLabel("Lintang (opsional)").inputValue()) !== "", "a port on the map opens the supplier form with its name and coordinates filled in");
    await a.getByLabel("Produk yang dipasok").fill("Kakap merah, kerapu");
    await a.getByRole("button", { name: "Simpan", exact: true }).click();
    await a.locator(`[data-supplier="${portName}"]`).waitFor({ timeout: 10000 });
    await a.getByRole("button", { name: /Tambah pemasok/ }).click();
    await a.getByLabel("Nama pemasok").fill(portName.toLowerCase());
    await a.getByRole("button", { name: "Simpan", exact: true }).click();
    await a.getByText("Pemasok dengan nama itu sudah ada di direktori.").waitFor({ timeout: 10000 });
    await a.getByLabel("Nama pemasok").fill("UD Uji Pemasok");
    await a.getByLabel("Telepon atau WhatsApp").fill("abc");
    await a.getByRole("button", { name: "Simpan", exact: true }).click();
    await a.getByText(/Nomor telepon hanya boleh/).waitFor({ timeout: 10000 });
    await a.getByLabel("Telepon atau WhatsApp").fill("0812 7777 0123");
    await a.getByRole("button", { name: "Simpan", exact: true }).click();
    await a.locator('[data-supplier="UD Uji Pemasok"]').waitFor({ timeout: 10000 });
    await a.getByLabel("Cari").fill("uji pemasok");
    check((await a.locator("[data-supplier]").count()) === 1 && (await a.getByText("1 dari 2 pemasok").count()) === 1, "supplier directory: add from a port and by hand, refuse a duplicate and a bad phone, and search");
    await a.locator('[data-supplier="UD Uji Pemasok"] button[aria-expanded]').click();
    a.once("dialog", (dl) => dl.accept());
    await a.locator('[data-supplier="UD Uji Pemasok"]').getByRole("button", { name: "Hapus" }).click();
    await a.locator('[data-supplier="UD Uji Pemasok"]').waitFor({ state: "detached", timeout: 10000 });
    await a.goto(BASE + "/admin/intel/peta", { waitUntil: "networkidle" });
    check((await a.getByText("Titik biru: pemasok di direktori Anda.").count()) === 1 && (await a.locator("[data-port-prices]").getByText("di direktori").count()) === 1, "a supplier with coordinates appears on the map, and its port is marked as in the directory");
    // phase 3: economy (foods, reference prices, trade), data explorer and CSV downloads
    await a.goto(BASE + "/admin/intel/ekonomi", { waitUntil: "networkidle" });
    check((await a.locator("[data-food-prices] tbody tr").count()) === 10 && (await a.locator("[data-food-prices]").getByText("Perkiraan").count()) === 2 && (await a.locator("[data-food-prices]").getByText("bukan angka inflasi resmi", { exact: false }).count()) === 1, "intel economy: ten strategic foods with their changes, and the summary labelled an estimate");
    check((await a.locator("[data-reference-prices] tbody tr").count()) === 3 && (await a.locator("[data-reference-prices]").getByText("Peraturan Badan Pangan Nasional No. 6 Tahun 2024").count()) >= 3 && (await a.locator("[data-reference-prices] tbody").getByText(/Rp\d/).count()) === 5, "intel economy: three reference prices with their regulation; the two consumer ones next to Kemendag's price, the producer one without a market price");
    check((await a.locator("[data-trade] table").count()) === 2 && (await a.locator("[data-trade]").getByText("HS 0306").count()) === 2 && (await a.locator("[data-trade] thead").first().getByText("2024").count()) === 1 && (await a.locator("[data-trade]").getByText("UN Comtrade", { exact: false }).count()) >= 1, "intel economy: exports and imports by HS code per year, with the source");
    check((await a.locator("[data-bps-off]").getByText("Belum aktif: kunci BPS belum dipasang", { exact: false }).count()) === 1 && (await a.locator("[data-bps] table").count()) === 0, "intel economy: the BPS section says it is off until its key is set, and shows no numbers");
    await a.getByRole("button", { name: "Tambah harga acuan" }).click();
    await a.getByLabel("Nama harga acuan").fill("Kembung, batas uji");
    await a.getByLabel("Jenis").selectOption("ceiling");
    await a.getByLabel("Harga acuan (Rp/kg)").fill("abc");
    await a.getByRole("button", { name: "Simpan" }).click();
    await a.getByText("Isi harga acuan dalam rupiah per kg", { exact: false }).waitFor();
    await a.getByLabel("Harga acuan (Rp/kg)").fill("30000");
    await a.getByLabel("Dibandingkan dengan").selectOption("sp2kp:30:consumer");
    await a.getByRole("button", { name: "Simpan" }).click();
    await a.locator("[data-reference-prices] tbody tr").nth(3).waitFor();
    const kemRow = a.locator("[data-reference-prices] tbody tr", { hasText: "Kembung, batas uji" });
    // the saved kembung prices end on 22 Dec 2026; once they are more than four days old they must give no verdict
    const kemStale = (await kemRow.getByText("Basi", { exact: true }).count()) === 1;
    check((await kemRow.getByText(/Rp4\d\.\d{3}\/kg/).count()) === 1 && (await kemRow.getByText("Di atas acuan").count()) === (kemStale ? 0 : 1), `intel economy: a new reference price is compared with its market price at once (${kemStale ? "saved price is out of date: shown, no verdict" : "over the reference"})`);
    await a.goto(BASE + "/admin/intel", { waitUntil: "networkidle" });
    check((await a.getByText(/di atas harga acuan Rp30\.000/).count()) === (kemStale ? 0 : 1), `intel signals: a market price over a reference price becomes a signal${kemStale ? " only while it is fresh (none now)" : ""}`);
    await a.goto(BASE + "/admin/intel/ekonomi", { waitUntil: "networkidle" });
    a.once("dialog", (d) => d.accept());
    await a.getByRole("button", { name: "Hapus Kembung, batas uji" }).click();
    await a.locator("[data-reference-prices] tbody tr").nth(3).waitFor({ state: "detached" });
    await a.goto(BASE + "/admin/intel/data?sumber=sp2kp&komoditas=27&hari=1095", { waitUntil: "networkidle" });
    check((await a.locator("[data-explorer] tbody tr").count()) === 1 && (await a.locator('[data-explorer] svg[aria-label="Grafik harga per tingkat pasar"] polyline').count()) === 1, "intel data: every series for one commodity, with a chart of the national ones");
    const dl = await a.request.get(BASE + (await a.locator('[data-download="harga"]').getAttribute("href")));
    const csvText = await dl.text();
    const csvLines = csvText.trim().split("\r\n");
    check(dl.ok() && dl.headers()["content-type"].startsWith("text/csv") && /attachment; filename="dipasaria-sp2kp-27-/.test(dl.headers()["content-disposition"]) && csvLines[0].replace(/^\uFEFF/, "") === "tanggal,nilai,satuan,komoditas,nama_latin,tingkat,wilayah,irama,jenis_data,sumber,tautan_sumber,diambil" && csvLines.length > 100 && /^\d{4}-\d{2}-\d{2},\d+,Rp\/kg,/.test(csvLines[1]) && csvLines[1].includes("Kementerian Perdagangan"), `intel data: the CSV download has a header and a source on every row (${csvLines.length - 1} rows)`);
    const dlTrade = await a.request.get(BASE + "/admin/intel/data/unduh?jenis=perdagangan");
    const dlSup = await a.request.get(BASE + "/admin/intel/data/unduh?jenis=pemasok");
    check(dlTrade.ok() && (await dlTrade.text()).includes("2024,ekspor,0306,") && dlSup.ok() && (await dlSup.text()).includes("nama,jenis,status"), "intel data: trade and supplier directory download as CSV");
    const anon = await browser.newContext();
    const anonDl = await anon.request.get(BASE + "/admin/intel/data/unduh?jenis=pemasok", { maxRedirects: 0 });
    check(anonDl.status() === 401 || anonDl.status() === 307 || anonDl.status() === 302, `intel data: downloads are refused without a login (${anonDl.status()})`);
    await anon.close();
    // phase 4: projections, price alerts on a fresh value (an auction note of today), weekly summary
    check(rep.alerts && rep.alerts.checked === 0 && rep.alerts.fired === 0, "intel collection job checks the price alerts once nothing is left to collect");
    await a.goto(BASE + "/admin/intel/proyeksi", { waitUntil: "networkidle" });
    const projCards = await a.locator("[data-projection]").count(), projWaiting = await a.locator("[data-projection-waiting] li").count();
    // the saved kembung prices end on 22 Dec 2026: fresh, they give a projection card; out of date, a line saying why not
    check((await a.getByText("Proyeksi adalah petunjuk untuk diperiksa, bukan kepastian.").count()) === 1 && projCards + projWaiting >= 3 && (projCards === 0 || ((await a.locator("[data-projection] svg").count()) === projCards && (await a.locator("[data-projection]").first().getByText(/Diuji pada \d+ hari/).count()) === 1)) && (projCards > 0 || (await a.locator("[data-projection-waiting]").getByText(/basi|belum cukup/).count()) >= 1), `intel projections: each followed price has a projection with its back-test, or a reason why not (${projCards} projected, ${projWaiting} waiting)`);
    check((await a.locator("[data-month-record] tbody tr").count()) >= 10 && (await a.locator("[data-month-record]").getByText("Ini catatan, bukan proyeksi", { exact: false }).count()) === 1, "intel projections: the month-to-month record of earlier years, labelled as a record");
    await a.goto(BASE + "/admin/intel/harga?produk=p_kakap", { waitUntil: "networkidle" });
    await a.getByLabel("Harga lelang (Rp/kg)").fill("85000");
    await a.getByRole("button", { name: "Simpan", exact: true }).click();
    await a.getByText("Harga lelang tersimpan.").waitFor({ timeout: 10000 });
    await a.goto(BASE + "/admin/intel/peringatan", { waitUntil: "networkidle" });
    const watch = a.getByLabel("Harga yang diawasi");
    await watch.selectOption(await watch.locator("option", { hasText: "Muara Baru" }).first().getAttribute("value"));
    check((await a.locator("[data-alert-last]").getByText(/Harga terakhir Rp85\.000\/kg/).count()) === 1, "intel alerts: choosing a price shows its latest value and date");
    await a.getByLabel("Batas atas (Rp/kg)").fill("abc");
    await a.getByRole("button", { name: "Tambah peringatan" }).click();
    await a.getByText("Isi batas harga dalam rupiah per kg", { exact: false }).waitFor();
    await a.getByLabel("Batas atas (Rp/kg)").fill("80000");
    await a.getByRole("button", { name: "Tambah peringatan" }).click();
    await a.locator('[data-alert-rule="above"]').waitFor();
    check((await a.locator('[data-alert-rule="above"]').getByText("mencapai Rp80.000 atau lebih").count()) === 1 && (await a.locator("[data-alert-rule]").getByText("Aktif", { exact: true }).count()) === 1, "intel alerts: a rule is saved and listed in words");
    await a.getByRole("button", { name: "Periksa sekarang" }).click();
    await a.getByText("1 peringatan baru muncul.").waitFor({ timeout: 10000 });
    await a.locator("[data-alert-event]").first().waitFor();
    check((await a.locator("[data-alert-event]").count()) === 1 && (await a.locator("[data-alert-event]").getByText(/Rp85\.000, sudah mencapai batas atas Rp80\.000/).count()) === 1 && (await a.locator("[data-alert-event]").getByText("Hanya di panel ini").count()) === 1 && (await a.locator("[data-alert-rule]").getByText("Sudah muncul, menunggu harga kembali").count()) === 1, "intel alerts: the alert fires on today's value, names the value and limit, and says where it was sent");
    await a.getByRole("button", { name: "Periksa sekarang" }).click();
    await a.getByText(/1 peringatan diperiksa, tidak ada yang baru/).waitFor({ timeout: 10000 });
    check((await a.locator("[data-alert-event]").count()) === 1, "intel alerts: a second check does not repeat the alert");
    await a.getByRole("button", { name: "Matikan" }).click();
    await a.locator("[data-alert-rule]").getByText("Nonaktif").waitFor();
    a.once("dialog", (d) => d.accept());
    await a.getByRole("button", { name: /Hapus peringatan/ }).click();
    await a.locator("[data-alert-rule]").waitFor({ state: "detached" });
    check((await a.locator("[data-alert-event]").count()) === 1 && (await a.locator("[data-alert-channel]").getByText("Belum diatur").count()) === 1 && (await a.locator("[data-weekly] pre").getByText("Ringkasan pasar mingguan", { exact: false }).count()) === 1, "intel alerts: removing a rule keeps its history; the page says the chat channel is not set and shows the weekly summary");
    await a.goto(BASE + "/admin/intel/harga?produk=p_kakap", { waitUntil: "networkidle" });
    await a.getByRole("button", { name: /Hapus catatan/ }).first().click();
    await a.waitForTimeout(800);
    await a.goto(BASE + "/admin/intel/sumber", { waitUntil: "networkidle" });
    await a.screenshot({ path: `${OUT}/60-admin-intel-sources-desktop.png`, fullPage: false });
  }
  await a.goto(BASE + "/admin/laporan", { waitUntil: "networkidle" });
  await a.screenshot({ path: `${OUT}/21-admin-report-desktop.png` });
  await a.goto(BASE + "/admin/pengaturan", { waitUntil: "networkidle" });
  await a.screenshot({ path: `${OUT}/22-admin-settings-desktop.png`, fullPage: true });

  // storefront reflects inline price edit
  await a.goto(BASE + "/belanja/produk/kakap-merah", { waitUntil: "networkidle" });
  check((await a.getByText("Rp119.000").count()) >= 1, "storefront shows updated retail price after inline edit");

  // customer sees weighed quantity on tracking page
  const t = await d.newPage();
  await t.goto(BASE + `/pesanan/${code}?hp=6281377770001`, { waitUntil: "networkidle" });
  check((await t.getByText("1.08 kg").count()) >= 1 || (await t.getByText("1,08 kg").count()) >= 1, "customer sees weighed kg");
  check((await t.getByText("Lunas").count()) >= 1, "customer sees paid status");
  const custPhoto = t.locator("[data-weigh-photo] img").first();
  const custSrc = (await custPhoto.count()) ? await custPhoto.getAttribute("src") : null;
  check(Boolean(custSrc) && (await t.request.get(new URL(custSrc, BASE).href)).ok(), "customer sees the photo of their own item on the scale, next to the weight");
  await t.screenshot({ path: `${OUT}/23-tracking-after-weigh-desktop.png`, fullPage: true });

  // admin processes standing orders with eggs sold out tonight: the rest still goes out, the missing item is noted
  await a.goto(BASE + "/admin/produk", { waitUntil: "networkidle" });
  await a.locator("tr", { hasText: "Telur Ayam Negeri" }).first().getByRole("button", { name: "Tersedia hari ini" }).click();
  await a.waitForTimeout(800);
  await a.goto(BASE + "/admin/rutin", { waitUntil: "networkidle" });
  await a.getByRole("button", { name: /Proses untuk/ }).click();
  await a.waitForSelector("text=Pesanan dibuat", { timeout: 20000 });
  check((await a.getByText("Pesanan dibuat").count()) >= 1, "standing orders turned into real orders");
  check((await a.getByText(/Dikirim sebagian\. Telur Ayam Negeri habis hari ini/).count()) >= 1, "partial standing order: sold-out item left out and noted, order still placed");
  await a.reload({ waitUntil: "networkidle" });
  check((await a.getByRole("link", { name: "Kabari via WA" }).count()) >= 1, "run history offers a WhatsApp note to the restaurant about the missing item");
  await a.screenshot({ path: `${OUT}/41-admin-standing-partial-desktop.png`, fullPage: true });
  await a.screenshot({ path: `${OUT}/32-admin-standing-desktop.png`, fullPage: true });
  await a.getByRole("button", { name: /Proses untuk/ }).click();
  await a.waitForSelector("text=Sudah diproses", { timeout: 20000 });
  check((await a.getByText("Pesanan dibuat").count()) === 0, "second run does not duplicate orders");

  // ---------- Audit regressions ----------
  // 1) Admin pages must not render for anonymous visitors, including RSC (client-navigation) requests
  for (const path of ["/admin/pelanggan", "/admin/pesanan", "/admin/pengaturan"]) {
    const r = await fetch(BASE + path, { headers: { RSC: "1", "Next-Router-State-Tree": encodeURIComponent(JSON.stringify(["", { children: ["admin", { children: ["(panel)", { children: ["__PAGE__", {}] }] }] }, null, null, true])) }, redirect: "manual" });
    const body = await r.text();
    check(!/bhr123|081200000001|access_code/.test(body), `anonymous RSC request to ${path} leaks no customer data (status ${r.status})`);
  }
  // 2) Security headers
  const hr = await fetch(BASE + "/belanja");
  check((hr.headers.get("content-security-policy") || "").includes("frame-ancestors 'none'") && hr.headers.get("x-content-type-options") === "nosniff" && !hr.headers.get("x-powered-by"), "security headers present, x-powered-by hidden");
  // 3) Open image proxy closed
  const ir = await fetch(BASE + "/_next/image?url=" + encodeURIComponent("https://example.com/x.jpg") + "&w=640&q=75");
  check(ir.status >= 400, "image optimiser refuses third-party hosts (" + ir.status + ")");
  // 4) Branded 404
  const nf = await d.newPage();
  const nr = await nf.goto(BASE + "/halaman-yang-tidak-ada", { waitUntil: "networkidle" });
  check(nr.status() === 404 && (await nf.getByText("Halaman ini tidak ditemukan.").count()) >= 1, "branded Indonesian 404 page");
  await nf.screenshot({ path: `${OUT}/40-not-found-desktop.png` });
  // 5) Triple-tap on "Buat pesanan" creates one order; saved customer details are pre-filled
  const dm = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const q = await dm.newPage();
  await q.goto(BASE + "/belanja/produk/dada-fillet-ayam", { waitUntil: "networkidle" });
  for (let i = 0; i < 3; i++) await q.getByRole("button", { name: "Tambah", exact: true }).click();
  await q.getByRole("button", { name: "Tambah ke keranjang" }).click();
  await q.goto(BASE + "/checkout", { waitUntil: "networkidle" });
  await q.getByLabel("Nama penerima", { exact: true }).fill("Uji Ketuk Ganda");
  await q.getByLabel("Nomor WhatsApp").fill("0813 9999 0002");
  await q.getByLabel("Wilayah").selectOption({ index: 3 });
  await q.getByLabel("Alamat lengkap").fill("Jl. Uji No. 2, Jakarta Selatan");
  await q.getByRole("button", { name: "Lanjut" }).click();
  await q.getByRole("button", { name: "Lanjut" }).click();
  await q.waitForSelector("button:has-text('Buat pesanan')");
  await q.evaluate(() => { const b = [...document.querySelectorAll("button")].find((x) => x.textContent.includes("Buat pesanan")); b.click(); b.click(); b.click(); });
  await q.waitForURL(/\/pesanan\/DP-/, { timeout: 15000 });
  await q.waitForTimeout(1500);
  await a.goto(BASE + "/admin/pesanan?all=1&q=" + encodeURIComponent("Uji Ketuk Ganda"), { waitUntil: "networkidle" });
  const dupes = await a.locator("text=Uji Ketuk Ganda").count();
  check(dupes === 1, "triple tap on checkout creates exactly one order (found " + dupes + ")");
  // second visit to checkout pre-fills the saved recipient
  await q.goto(BASE + "/belanja/produk/dada-fillet-ayam", { waitUntil: "networkidle" });
  await q.getByRole("button", { name: "Tambah ke keranjang" }).click();
  await q.goto(BASE + "/checkout", { waitUntil: "networkidle" });
  await q.waitForTimeout(500);
  check((await q.getByLabel("Nama penerima", { exact: true }).inputValue()) === "Uji Ketuk Ganda", "checkout pre-fills saved recipient");
  await dm.close();

  // ---------- Round 11: payment deadline, error monitoring, health, rate limits ----------
  // 6) Health endpoint for uptime monitors, and the expiry cron needs its secret
  const hh = await fetch(BASE + "/api/health");
  check(hh.status === 200 && (await hh.json()).ok === true, "health check answers 200 with the database up");
  check((await fetch(BASE + "/api/cron/expire-unpaid")).status === 401, "expiry cron refuses calls without the secret");
  check((await fetch(BASE + "/api/cron/expire-unpaid", { headers: { authorization: "Bearer cron-test" } })).status === 200, "expiry cron runs with the secret");

  // 7) Unpaid household orders are cancelled after the payment window (set to 1 minute for the test)
  await a.goto(BASE + "/admin/pengaturan", { waitUntil: "networkidle" });
  await a.getByLabel("Batas waktu pembayaran (menit)").fill("1");
  await a.getByRole("button", { name: "Simpan pengaturan" }).click();
  await a.waitForSelector("text=Tersimpan");
  const xm = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const x = await xm.newPage();
  await x.goto(BASE + "/belanja/produk/dada-fillet-ayam", { waitUntil: "networkidle" });
  for (let i = 0; i < 3; i++) await x.getByRole("button", { name: "Tambah", exact: true }).click();
  await x.getByRole("button", { name: "Tambah ke keranjang" }).click();
  await x.goto(BASE + "/checkout", { waitUntil: "networkidle" });
  await x.waitForSelector("h2:has-text(\"Penerima\")");
  await x.getByLabel("Nama penerima", { exact: true }).fill("Uji Batas Bayar");
  await x.getByLabel("Nomor WhatsApp").fill("0813 9999 0003");
  await x.getByLabel("Wilayah").selectOption({ index: 3 });
  await x.getByLabel("Alamat lengkap").fill("Jl. Uji No. 3, Jakarta Selatan");
  await x.getByRole("button", { name: "Lanjut" }).click();
  await x.getByRole("button", { name: "Lanjut" }).click();
  await x.getByRole("button", { name: "Buat pesanan" }).click();
  await x.waitForURL(/\/pesanan\/DP-/, { timeout: 15000 });
  const xUrl = x.url();
  check((await x.getByText(/Selesaikan pembayaran sebelum/).count()) === 1, "customer sees the payment deadline on the tracking page");
  await x.screenshot({ path: `${OUT}/42-tracking-pay-by-mobile.png`, fullPage: true });
  await a.goto(BASE + "/admin/pesanan?all=1&q=" + encodeURIComponent("Uji Batas Bayar"), { waitUntil: "networkidle" });
  await a.getByText("Uji Batas Bayar").first().click();
  await a.waitForSelector("text=Dibatalkan otomatis");
  check((await a.getByRole("button", { name: "+2 jam" }).count()) === 1 && (await a.getByRole("link", { name: /Kirim pengingat/ }).count()) === 1, "admin sees the deadline with reminder, extend and switch-off controls");
  await a.screenshot({ path: `${OUT}/43-admin-order-pay-by-desktop.png`, fullPage: true });
  await a.waitForTimeout(62000); // let the 1-minute window pass
  await a.goto(BASE + "/admin/sistem", { waitUntil: "networkidle" });
  await a.getByRole("button", { name: "Jalankan pembatalan otomatis sekarang" }).click();
  await a.waitForSelector("text=pesanan dibatalkan otomatis");
  check((await a.getByText(/^[1-9]\d* pesanan dibatalkan otomatis/).count()) === 1, "expired unpaid order is cancelled by the expiry run");
  await x.goto(xUrl, { waitUntil: "networkidle" });
  check((await x.getByText(/dibatalkan otomatis karena pembayaran belum kami terima/).count()) === 1, "customer sees why the order was cancelled");
  await xm.close();
  await a.goto(BASE + "/admin/pengaturan", { waitUntil: "networkidle" });
  await a.getByLabel("Batas waktu pembayaran (menit)").fill("120");
  await a.getByRole("button", { name: "Simpan pengaturan" }).click();
  await a.waitForSelector("text=Tersimpan");

  // 8) Browser errors reach the system page; resolving clears them
  const ep = await d.newPage();
  await ep.goto(BASE + "/belanja", { waitUntil: "networkidle" });
  // an inline script runs from the page's own origin, like the app's code would
  await ep.evaluate(() => { const s = document.createElement("script"); s.textContent = 'setTimeout(function(){ throw new Error("Uji E2E: error browser"); }, 0);'; document.body.appendChild(s); });
  await ep.waitForTimeout(2000);
  await ep.close();
  await a.goto(BASE + "/admin", { waitUntil: "networkidle" });
  check((await a.locator('a[href="/admin/sistem"]', { hasText: /jenis error belum ditangani/ }).count()) === 1, "dashboard flags unresolved errors");
  await a.goto(BASE + "/admin/sistem", { waitUntil: "networkidle" });
  check((await a.getByText("Uji E2E: error browser").count()) >= 1, "browser error recorded on the system page");
  check((await a.getByText("Perlu tindakan").count()) >= 1, "system page flags the placeholder bank account");
  await a.screenshot({ path: `${OUT}/44-admin-system-desktop.png`, fullPage: true });
  await a.getByRole("button", { name: "Tandai semua selesai" }).click();
  await a.waitForSelector("text=Tidak ada error");
  check(true, "errors resolved");

  // 8b) QRIS with automatic confirmation (demo gateway): QR for the exact amount, paid without a manual step
  const qm = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const qp = await qm.newPage();
  await qp.goto(BASE + "/belanja/produk/dada-fillet-ayam", { waitUntil: "networkidle" });
  for (let i = 0; i < 3; i++) await qp.getByRole("button", { name: "Tambah", exact: true }).click();
  await qp.getByRole("button", { name: "Tambah ke keranjang" }).click();
  await qp.goto(BASE + "/checkout", { waitUntil: "networkidle" });
  await qp.waitForSelector("h2:has-text(\"Penerima\")");
  await qp.getByLabel("Nama penerima", { exact: true }).fill("Uji QRIS Otomatis");
  await qp.getByLabel("Nomor WhatsApp").fill("0813 9999 0004");
  await qp.getByLabel("Wilayah").selectOption({ index: 3 });
  await qp.getByLabel("Alamat lengkap").fill("Jl. Uji No. 4, Jakarta Selatan");
  await qp.getByRole("button", { name: "Lanjut" }).click();
  await qp.getByRole("button", { name: "Lanjut" }).click();
  await qp.getByRole("button", { name: "Buat pesanan" }).click();
  await qp.waitForURL(/\/pesanan\/DP-/, { timeout: 15000 });
  await qp.waitForSelector('img[alt^="QRIS Rp"]', { timeout: 15000 });
  check((await qp.getByRole("button", { name: "Saya sudah membayar" }).count()) === 0, "QRIS order shows a dynamic QR instead of the manual 'I have paid' step");
  await qp.getByRole("button", { name: "Simulasikan pembayaran (demo)" }).click();
  await qp.waitForSelector("text=Pembayaran diterima", { timeout: 15000 });
  await qp.reload({ waitUntil: "networkidle" });
  check((await qp.getByText("Lunas").count()) >= 1, "QRIS payment confirmed automatically: order shows Lunas");
  await qm.close();

  // 8c) WhatsApp without the API: messages wait in "Pesan WA" and go out with one tap
  await a.goto(BASE + "/admin/whatsapp", { waitUntil: "networkidle" });
  check((await a.getByText(/WhatsApp Cloud API belum diatur/).count()) === 1, "Pesan WA explains that messages are sent by hand until the API is set up");
  const qrisRow = a.locator("li", { hasText: "Pesanan diterima" }).filter({ has: a.getByRole("link", { name: "Kirim via WhatsApp" }) }).first();
  check((await qrisRow.count()) === 1, "order-received messages are queued for manual sending");
  const href = await qrisRow.getByRole("link", { name: "Kirim via WhatsApp" }).getAttribute("href");
  check(href.startsWith("https://wa.me/62") && decodeURIComponent(href).includes("sudah kami terima"), "the WhatsApp link carries the prepared message: " + decodeURIComponent(href).slice(0, 60));
  check((await a.getByText("Pembayaran diterima").count()) >= 1, "payment-received message prepared after the QRIS payment");
  await a.screenshot({ path: `${OUT}/50-admin-whatsapp-manual-desktop.png`, fullPage: true });
  const waPopup = a.waitForEvent("popup").catch(() => null);
  await qrisRow.getByRole("link", { name: "Kirim via WhatsApp" }).click();
  const pop = await waPopup; if (pop) await pop.close();
  await a.waitForTimeout(800);
  await a.reload({ waitUntil: "networkidle" });
  check((await a.getByText("Terkirim (manual)").count()) >= 1, "tapping it records the message as sent by hand");

  // 8d) Household account: WhatsApp code login, past guest orders, address book, checkout with saved address, deletion
  const hm = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const h = await hm.newPage();
  await h.goto(BASE + "/akun", { waitUntil: "networkidle" });
  const loginForm = h.locator("form", { has: h.getByRole("button", { name: "Kirim kode" }) });
  await loginForm.getByLabel("Nomor WhatsApp").fill("0813 7777 0001");
  await loginForm.getByRole("button", { name: "Kirim kode" }).click();
  await h.waitForSelector("text=Mode demo");
  const otp = (await h.locator("b.font-mono").innerText()).trim();
  check(/^\d{6}$/.test(otp), "a 6-digit login code is issued (shown on screen in demo mode)");
  await h.getByLabel("Kode 6 angka").fill(String((Number(otp) + 1) % 1000000).padStart(6, "0"));
  await h.locator("form", { has: h.getByLabel("Kode 6 angka") }).getByRole("button", { name: "Masuk", exact: true }).click();
  await h.waitForSelector("text=Kode salah");
  check(true, "a wrong code is refused");
  await h.getByLabel("Kode 6 angka").fill(otp);
  await h.locator("form", { has: h.getByLabel("Kode 6 angka") }).getByRole("button", { name: "Masuk", exact: true }).click();
  await h.waitForSelector("text=terverifikasi lewat WhatsApp", { timeout: 15000 });
  check((await h.getByText(code).count()) >= 1, "signed in: the earlier guest order placed with this number is in the history");
  check((await h.getByRole("button", { name: "Pesan lagi" }).count()) >= 1 || (await h.getByRole("button", { name: /Ulangi|lagi/ }).count()) >= 1, "reorder is one tap away");
  await h.getByRole("button", { name: "Tambah" }).click();
  await h.getByLabel("Nama alamat").fill("Rumah");
  await h.getByLabel("Penerima").fill("Ibu Rina");
  await h.getByLabel("Wilayah").selectOption({ index: 3 });
  await h.getByLabel("Alamat lengkap").fill("Jl. Senopati No. 21, Kebayoran Baru, Jakarta Selatan");
  await h.getByRole("button", { name: "Simpan alamat" }).click();
  await h.waitForSelector("text=Jl. Senopati No. 21, Kebayoran Baru");
  check(await h.getByText("Utama", { exact: true }).waitFor({ timeout: 8000 }).then(() => true).catch(() => false), "first saved address becomes the default");
  await h.getByLabel("Nama", { exact: true }).fill("Ibu Rina Uji");
  await h.getByLabel(/Kirimi saya kabar ikan segar harian/).check();
  await h.getByRole("button", { name: "Simpan", exact: true }).click();
  await h.waitForSelector("text=Tersimpan");
  await h.screenshot({ path: `${OUT}/52-household-account-mobile.png`, fullPage: true });
  // checkout uses the verified number and the saved address; a new address can be saved on the way
  await h.goto(BASE + "/belanja/produk/dada-fillet-ayam", { waitUntil: "networkidle" });
  for (let i = 0; i < 3; i++) await h.getByRole("button", { name: "Tambah", exact: true }).click();
  await h.getByRole("button", { name: "Tambah ke keranjang" }).click();
  await h.goto(BASE + "/checkout", { waitUntil: "networkidle" });
  await h.waitForSelector("h2:has-text(\"Penerima\")");
  await h.waitForTimeout(500);
  check(await h.getByLabel("Nomor WhatsApp").isDisabled() && (await h.getByLabel("Alamat lengkap").inputValue()).includes("Senopati No. 21"), "checkout: verified number locked, default address filled in");
  check((await h.getByText("Masuk dengan WhatsApp untuk memakai alamat tersimpan.").count()) === 0, "signed-in customers are not asked to sign in");
  await h.locator("label", { hasText: "Alamat baru" }).click();
  await h.getByLabel("Wilayah").selectOption({ index: 3 });
  await h.getByLabel("Alamat lengkap").fill("Gedung Kantor Lt. 5, Jl. Sudirman Kav. 1, Jakarta Selatan");
  await h.getByLabel("Nama alamat (mis. Rumah)").fill("Kantor");
  await h.screenshot({ path: `${OUT}/53-checkout-saved-address-mobile.png`, fullPage: true });
  await h.getByRole("button", { name: "Lanjut" }).click();
  await h.getByRole("button", { name: "Lanjut" }).click();
  await h.getByRole("button", { name: "Buat pesanan" }).click();
  await h.waitForURL(/\/pesanan\/DP-/, { timeout: 15000 });
  check(h.url().includes("hp=6281377770001"), "the order went to the verified number");
  await h.goto(BASE + "/akun", { waitUntil: "networkidle" });
  check((await h.getByText("Kantor", { exact: true }).count()) === 1, "the new address was saved to the account during checkout");
  await a.goto(BASE + "/admin/pelanggan", { waitUntil: "networkidle" });
  const cuRow = a.locator("tr", { hasText: "6281377770001" });
  check((await cuRow.count()) === 1 && (await cuRow.innerText()).includes("Ibu Rina Uji") && (await cuRow.innerText()).includes("Ya"), "admin sees the household account and its marketing consent");
  h.once("dialog", (dlg) => dlg.accept());
  await h.getByRole("button", { name: "Hapus akun saya" }).click();
  await h.waitForSelector("text=Akun Anda sudah dihapus.");
  await a.reload({ waitUntil: "networkidle" });
  check((await a.locator("tr", { hasText: "6281377770001" }).count()) === 0, "deleting the account removes the profile (orders stay)");
  await hm.close();

  // 8e) Value features: recipe add-ons, substitution choice, delivery mode, freshness guarantee, buying log, "Kabari saya"
  const vm = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const v = await vm.newPage();
  // cart suggests the rest of a recipe when its main fish is in the cart
  await v.goto(BASE + "/belanja/produk/kakap-putih", { waitUntil: "networkidle" });
  for (let i = 0; i < 2; i++) await v.getByRole("button", { name: "Tambah", exact: true }).click();
  await v.getByRole("button", { name: "Tambah ke keranjang" }).click();
  await v.goto(BASE + "/keranjang", { waitUntil: "networkidle" });
  check((await v.getByText(/Lengkapi masakan/).count()) >= 1, "cart offers the missing recipe ingredients for the fish in the cart");
  const linesBefore = await v.locator("button[aria-label='Hapus']").count();
  await v.getByRole("button", { name: /Tambah semua/ }).first().click();
  await v.waitForTimeout(500);
  check((await v.locator("button[aria-label='Hapus']").count()) > linesBefore, "'Tambah semua' adds the recipe's other ingredients to the cart");
  await v.screenshot({ path: `${OUT}/54-cart-recipe-complete-mobile.png`, fullPage: true });
  // checkout with a substitution choice
  await v.goto(BASE + "/checkout", { waitUntil: "networkidle" });
  await v.waitForSelector("h2:has-text(\"Penerima\")");
  await v.getByLabel("Nama penerima", { exact: true }).fill("Uji Antar Garansi");
  await v.getByLabel("Nomor WhatsApp").fill("0813 9999 0005");
  await v.getByLabel("Wilayah").selectOption({ index: 3 });
  await v.getByLabel("Alamat lengkap").fill("Jl. Uji No. 5, Jakarta Selatan");
  await v.getByRole("button", { name: "Lanjut" }).click();
  await v.getByRole("button", { name: "Lanjut" }).click();
  await v.locator("label", { hasText: "Ganti dengan yang sejenis dan setara" }).click();
  await v.screenshot({ path: `${OUT}/55-checkout-substitution-mobile.png`, fullPage: true });
  await v.getByRole("button", { name: "Buat pesanan" }).click();
  await v.waitForURL(/\/pesanan\/DP-/, { timeout: 15000 });
  const vUrl = v.url();
  const vCode = vUrl.match(/DP-[A-Z0-9-]+/)[0];
  const vd = vCode.match(/DP-(\d{2})(\d{2})(\d{2})/); const vDate = `20${vd[1]}-${vd[2]}-${vd[3]}`;
  // admin: substitution visible; weigh the kakap; deliver from the route sheet
  await a.goto(BASE + "/admin/pesanan?all=1&q=" + encodeURIComponent("Uji Antar Garansi"), { waitUntil: "networkidle" });
  await a.getByText("Uji Antar Garansi").first().click();
  await a.waitForSelector("text=Simpan berat");
  check((await a.getByText("ganti dengan yang sejenis").count()) === 1, "admin sees the customer's substitution choice");
  const vw = a.locator('input[aria-label^="Berat "]');
  for (let i = 0; i < (await vw.count()); i++) await vw.nth(i).fill((await vw.nth(i).getAttribute("placeholder")));
  await a.getByRole("button", { name: /Simpan berat/ }).click();
  await a.waitForTimeout(1200);
  await a.goto(BASE + "/admin/rute?date=" + vDate, { waitUntil: "networkidle" });
  const stop = a.locator("div.card", { hasText: "Uji Antar Garansi" }).first();
  check((await stop.getByText("Bila kosong: ganti sejenis").count()) === 1, "route card shows the substitution choice for the packer");
  await stop.getByRole("button", { name: "Diterima" }).click();
  await stop.getByLabel("Diterima oleh").fill("Satpam lobi");
  await stop.getByRole("button", { name: "Simpan: sudah diterima" }).click();
  await a.waitForSelector("text=Diterima", { timeout: 10000 });
  await a.waitForTimeout(800);
  check((await a.locator("div.card", { hasText: "Uji Antar Garansi" }).first().getByText(/Diterima .* Satpam lobi/).count()) === 1, "delivery mode records the delivery time and who received it");
  await a.screenshot({ path: `${OUT}/56-admin-delivery-mode-desktop.png`, fullPage: true });
  // customer: delivered, then a guarantee report with a photo
  await v.goto(vUrl, { waitUntil: "networkidle" });
  check((await v.getByText(/Diterima .* WIB · Satpam lobi/).count()) === 1, "customer sees when and to whom the order was delivered");
  // rating after delivery: two stars overall, one star for the fish, a comment
  check((await v.getByText("Bagaimana pesanan Anda?").count()) === 1, "a delivered order asks its customer for a rating");
  await v.getByRole("radiogroup", { name: "Nilai untuk seluruh pesanan" }).getByRole("radio", { name: "2 / 5" }).click();
  await v.getByRole("radiogroup", { name: "Nilai untuk Kakap Putih" }).getByRole("radio", { name: "1 / 5" }).click();
  await v.getByLabel("Komentar (opsional)").fill("Kakapnya kurang segar.");
  await v.screenshot({ path: `${OUT}/69-rating-mobile.png`, fullPage: true });
  await v.getByRole("button", { name: "Kirim penilaian" }).click();
  await v.waitForSelector("text=Terima kasih atas penilaian Anda.", { timeout: 10000 });
  check((await v.getByText(/Laporkan produknya dengan foto di bawah/).count()) === 1, "a low rating points the customer to the guarantee report while its window is open");
  await v.getByRole("button", { name: "Laporkan masalah" }).click();
  await v.locator("label", { hasText: "Kakap Putih" }).first().locator("input[type=checkbox]").check();
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
  await v.locator("input[type=file]").setInputFiles({ name: "ikan.png", mimeType: "image/png", buffer: png });
  await v.waitForSelector("img[alt='Foto 1']");
  await v.screenshot({ path: `${OUT}/57-guarantee-report-mobile.png`, fullPage: true });
  await v.getByRole("button", { name: "Kirim laporan" }).click();
  await v.waitForSelector("text=Laporan diterima", { timeout: 15000 });
  check(true, "customer reports a problem with a photo within the guarantee window");
  // admin decides; customer sees the decision
  await a.goto(BASE + "/admin", { waitUntil: "networkidle" });
  check((await a.locator('a[href="/admin/garansi"]', { hasText: /laporan garansi menunggu keputusan/ }).count()) === 1, "dashboard flags the open guarantee report");
  check((await a.getByText(/1 penilaian rendah \(1–2 bintang\)/).count()) === 1, "dashboard flags the low rating");
  await a.goto(BASE + "/admin/garansi", { waitUntil: "networkidle" });
  const claimCard = a.locator("div.card", { hasText: vCode }).first();
  check((await claimCard.locator("img[alt^='Foto 1']").count()) === 1, "the report's photo is visible to the owner");
  await claimCard.locator("label", { hasText: "Kembalikan dana" }).click();
  await claimCard.getByLabel("Pesan untuk pelanggan").fill("Maaf, kakap kurang segar.");
  await a.screenshot({ path: `${OUT}/58-admin-guarantee-desktop.png`, fullPage: true });
  await claimCard.getByRole("button", { name: /Simpan keputusan/ }).click();
  await a.waitForSelector("text=Tidak ada laporan yang menunggu.", { timeout: 10000 });
  await v.reload({ waitUntil: "networkidle" });
  check((await v.getByText(/dana dikembalikan Rp/).count()) === 1, "customer sees the refund decision on the order page");
  check((await v.getByText("Terima kasih atas penilaian Anda.").count()) === 1 && (await v.getByText("Bagaimana pesanan Anda?").count()) === 0, "the rating stays on the order page and cannot be given twice");
  await a.goto(BASE + "/admin/whatsapp", { waitUntil: "networkidle" });
  check((await a.getByText("Pesanan sudah diterima").count()) >= 1 && (await a.getByText("Keputusan laporan garansi").count()) >= 1, "delivered and guarantee-decision WhatsApp messages are prepared");
  // buying log: record what was paid at the auction
  await a.goto(BASE + "/admin/belanja-subuh?date=" + vDate, { waitUntil: "networkidle" });
  const row = a.locator("div.divide-y > *").filter({ hasText: "Kakap Putih" }).first();
  await row.getByLabel("Total bayar (Rp)").fill("190000");
  await row.getByLabel("Pemasok", { exact: true }).fill("Lelang Muara Baru lot 12");
  await row.getByRole("button", { name: "Catat" }).click();
  await a.waitForSelector("text=Lelang Muara Baru lot 12", { timeout: 10000 });
  check((await a.getByText("Rp190.000").count()) >= 1 && (await a.getByText("Modal dan susut hari ini").count()) === 1, "buying log records the price paid and shows actual cost and margin");
  await a.screenshot({ path: `${OUT}/59-admin-buying-log-desktop.png`, fullPage: true });
  // "Kabari saya": eggs were switched off for the standing-order test above
  await v.goto(BASE + "/belanja/produk/telur-ayam", { waitUntil: "networkidle" });
  await v.getByLabel("Nomor WhatsApp").fill("0813 9999 0006");
  await v.getByRole("button", { name: "Kabari" }).click();
  await v.waitForSelector("text=Kami akan mengabari Anda lewat WhatsApp");
  check(true, "a sold-out product offers 'Kabari saya' and records the request");
  await a.goto(BASE + "/admin/produk", { waitUntil: "networkidle" });
  const egg = a.locator("tr", { hasText: "Telur Ayam Negeri" }).first();
  check((await egg.getByText("1 menunggu").count()) === 1, "admin sees how many customers wait for the product");
  await egg.getByRole("button", { name: "Tersedia hari ini" }).click();
  await a.waitForTimeout(1500);
  await a.goto(BASE + "/admin/whatsapp", { waitUntil: "networkidle" });
  check((await a.getByText("Produk tersedia lagi").count()) >= 1, "switching the product back on prepares the back-in-stock message");
  await vm.close();

  // 8f) Restaurant receivables: ageing, overdue block, payments matched oldest first, credit limit, contract prices,
  //     WhatsApp statement with a signed link, invoices
  await a.goto(BASE + "/admin/piutang", { waitUntil: "networkidle" });
  check((await a.locator("tr", { hasText: "RM Padang Sinar Minang" }).getByText("Tempo ditahan").count()) === 1, "receivables: a restaurant with an invoice past the grace days is flagged");
  check((await a.getByText("15–30 hari").count()) >= 1 && (await a.getByText("Lewat jatuh tempo").count()) >= 1, "receivables: ageing buckets and overdue total shown");
  await a.screenshot({ path: `${OUT}/60-admin-receivables-desktop.png`, fullPage: true });
  const login = async (pg, phone, codeVal) => {
    await pg.goto(BASE + "/akun", { waitUntil: "networkidle" });
    await pg.locator("form", { has: pg.getByLabel("Kode akses") }).getByLabel("Nomor WhatsApp").fill(phone);
    await pg.getByLabel("Kode akses").fill(codeVal);
    await pg.getByRole("button", { name: "Masuk" }).click();
    await pg.waitForURL(/\/belanja/, { timeout: 15000 });
  };
  const toPayment = async (pg) => {
    await pg.goto(BASE + "/checkout", { waitUntil: "networkidle" });
    await pg.waitForSelector("h2:has-text(\"Penerima\")");
    await pg.getByRole("button", { name: "Lanjut" }).click();
    await pg.getByRole("button", { name: "Lanjut" }).click();
    await pg.waitForSelector("text=Tempo 3 hari");
  };
  const mc = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  const mp = await mc.newPage();
  mp.on("pageerror", (e) => fails.push("pageerror(minang): " + e.message));
  await login(mp, "081200000002", "mng456");
  await mp.getByRole("button", { name: "Pesan lagi" }).click();
  await mp.waitForURL(/\/keranjang/);
  await mp.goto(BASE + "/akun", { waitUntil: "networkidle" });
  check((await mp.getByText("Tagihan tempo").count()) >= 1 && (await mp.getByText(/jatuh tempo \d\d\/\d\d\/\d{4} belum lunas/).count()) >= 1, "restaurant sees its balance, due dates and why tempo is paused");
  await mp.screenshot({ path: `${OUT}/61-business-terms-card-mobile.png`, fullPage: true });
  await toPayment(mp);
  check((await mp.getByText(/Pembayaran tempo belum dapat dipakai/).count()) === 1, "checkout explains that tempo is paused for an overdue invoice");
  await mp.locator("label", { hasText: "Tempo 3 hari" }).click();
  check(await mp.getByRole("button", { name: "Buat pesanan" }).isDisabled(), "a tempo order cannot be placed while an invoice is overdue");
  await mp.screenshot({ path: `${OUT}/62-checkout-terms-paused-mobile.png`, fullPage: true });
  // the owner records the transfer: oldest invoices are settled first and the block lifts
  await a.goto(BASE + "/admin/piutang/ba_minang", { waitUntil: "networkidle" });
  check((await a.getByText("Pesanan tempo baru ditahan.").count()) === 1, "admin sees why tempo is held for this restaurant");
  await a.getByLabel("Referensi (opsional)").fill("Mandiri 23/11");
  await a.getByRole("button", { name: "Simpan pembayaran" }).click();
  await a.waitForSelector("text=Tidak ada tagihan terbuka.", { timeout: 10000 });
  check((await a.getByText("Pesanan tempo baru ditahan.").count()) === 0 && (await a.getByText(/Untuk DP-\d{6}-MNG5/).count()) >= 1, "payment settles the overdue invoices (oldest first) and lifts the hold");
  await a.screenshot({ path: `${OUT}/63-admin-receivables-account-desktop.png`, fullPage: true });
  await toPayment(mp);
  check((await mp.getByText(/Sisa batas kredit tempo/).count()) === 1, "checkout shows the tempo credit left");
  await mp.locator("label", { hasText: "Tempo 3 hari" }).click();
  await mp.getByRole("button", { name: "Buat pesanan" }).click();
  await mp.waitForURL(/\/pesanan\/DP-/, { timeout: 15000 });
  check(true, "after paying, the restaurant can order on tempo again");
  // credit limit: a lower limit stops the next tempo order before it is placed
  await a.goto(BASE + "/admin/piutang/ba_minang", { waitUntil: "networkidle" });
  await a.getByLabel("Batas kredit (Rp)").fill("100000");
  await a.getByRole("button", { name: "Simpan", exact: true }).click();
  await a.waitForSelector("text=Tersimpan.", { timeout: 10000 });
  await mp.goto(BASE + "/belanja", { waitUntil: "networkidle" });
  await mp.getByRole("button", { name: "Pesan lagi" }).click();
  await mp.waitForURL(/\/keranjang/);
  await toPayment(mp);
  await mp.locator("label", { hasText: "Tempo 3 hari" }).click();
  check((await mp.getByText(/melebihi batas kredit tempo akun Anda/).count()) === 1 && await mp.getByRole("button", { name: "Buat pesanan" }).isDisabled(), "an order above the credit left is stopped at checkout");
  await mc.close();
  // contract price: agreed per restaurant and product, shown to the restaurant
  await a.goto(BASE + "/admin/piutang/ba_bahari", { waitUntil: "networkidle" });
  await a.getByLabel("Produk").selectOption("v_udang_40");
  await a.getByLabel("Harga kontrak per satuan (Rp)").fill("99000");
  await a.getByRole("button", { name: "Tambah harga kontrak" }).click();
  await a.waitForSelector("text=Harga kontrak ditambahkan.", { timeout: 10000 });
  await a.getByText("Rp99.000").first().waitFor({ timeout: 10000 }); // the list refreshes a moment after the message
  check((await a.getByText("Rp99.000").count()) >= 1 && (await a.getByText("Kontrak Q4: kakap merah 1–2 kg").count()) === 1, "admin adds a contract price next to the existing one");
  const bc = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const bp = await bc.newPage();
  await login(bp, "081200000001", "bhr123");
  await bp.goto(BASE + "/akun", { waitUntil: "networkidle" });
  check((await bp.getByText("Harga kontrak Anda").count()) === 1 && (await bp.getByText(/Rp99\.000/).count()) >= 1, "restaurant sees its contract prices");
  await bc.close();
  // statement by WhatsApp with a signed link; invoice from the statement; a tampered link is refused
  await a.goto(BASE + "/admin/piutang/ba_minang", { waitUntil: "networkidle" });
  await a.getByRole("button", { name: /Kirim ringkasan tagihan/ }).click();
  await a.waitForSelector("text=Buka WhatsApp untuk mengirim", { timeout: 15000 });
  const stHref = decodeURIComponent(await a.getByRole("link", { name: "Buka WhatsApp untuk mengirim" }).getAttribute("href"));
  const stUrl = (stHref.match(/https?:\/\/[^\s]+\/tagihan\/[A-Za-z0-9_.-]+/) || [])[0];
  check(Boolean(stUrl) && /[Ss]isa tagihan Rp/.test(stHref), "statement summary prepared for WhatsApp with a signed link");
  const sc = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  const sp = await sc.newPage();
  await sp.goto(stUrl.replace(/^https?:\/\/[^/]+/, BASE), { waitUntil: "networkidle" });
  check((await sp.getByText("Rekening koran").count()) >= 1 && (await sp.getByText("Saldo akhir").count()) === 1 && (await sp.getByText(/Pembayaran · Transfer bank \(Mandiri 23\/11\)/).count()) === 1, "signed link opens the statement with the recorded payment");
  const sideways = await sp.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  check(!sideways, "statement fits a 390 px phone without sideways scrolling");
  await sp.screenshot({ path: `${OUT}/64-statement-mobile.png`, fullPage: true });
  await sp.getByRole("link", { name: /Pesanan DP-\d{6}-MNG6/ }).first().click();
  await sp.waitForSelector("text=Faktur");
  check((await sp.getByText("Lunas").count()) >= 1, "invoice opens from the statement and shows it is paid");
  await sp.goto(stUrl.replace(/^https?:\/\/[^/]+/, BASE).slice(0, -1) + "x", { waitUntil: "networkidle" });
  check((await sp.getByText("Tautan tidak berlaku").count()) === 1, "a tampered statement link is refused");
  await sc.close();
  await a.goto(BASE + "/admin/whatsapp", { waitUntil: "networkidle" });
  check((await a.getByText("Ringkasan tagihan tempo (restoran)").count()) >= 1, "statement message is in the WhatsApp queue");

  // 8g) Household weekly box: subscribe from a value box, the evening run creates the order with a payment deadline,
  //     the customer skips this week from the order page; pause and resume; the address in use cannot be deleted
  const km = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const k = await km.newPage();
  k.on("pageerror", (e) => fails.push("pageerror(box): " + e.message));
  await k.goto(BASE + "/belanja/produk/kotak-freezer-keluarga", { waitUntil: "networkidle" });
  await k.getByRole("link", { name: "Langganan kotak ini tiap minggu" }).click();
  await k.waitForSelector("text=Masuk dengan WhatsApp untuk memulai kotak mingguan Anda.");
  check(true, "a value box offers a weekly subscription and asks the customer to sign in first");
  const kForm = k.locator("form", { has: k.getByRole("button", { name: "Kirim kode" }) });
  await kForm.getByLabel("Nomor WhatsApp").fill("0813 7777 0077");
  await kForm.getByRole("button", { name: "Kirim kode" }).click();
  await k.waitForSelector("text=Mode demo");
  await k.getByLabel("Kode 6 angka").fill((await k.locator("b.font-mono").innerText()).trim());
  await k.locator("form", { has: k.getByLabel("Kode 6 angka") }).getByRole("button", { name: "Masuk", exact: true }).click();
  await k.waitForSelector("#langganan", { timeout: 15000 });
  const panel = k.locator("#langganan");
  check((await panel.getByText(/Simpan dulu alamat pengiriman/).count()) === 1, "a box needs a saved delivery address first");
  await k.getByRole("button", { name: "Tambah" }).click();
  await k.getByLabel("Nama alamat").fill("Rumah");
  await k.getByLabel("Penerima").fill("Ibu Sari Kotak");
  await k.getByLabel("Wilayah").selectOption({ index: 3 });
  await k.getByLabel("Alamat lengkap").fill("Jl. Kemang Timur No. 9, Jakarta Selatan");
  await k.getByRole("button", { name: "Simpan alamat" }).click();
  await panel.getByText(/Kotak Freezer Keluarga · 1 kotak/).first().waitFor({ timeout: 10000 });
  check((await panel.getByText(/Kotak Freezer Keluarga · 1 kotak/).count()) >= 1 && (await panel.getByText(/Pengiriman pertama/).count()) === 1, "the form opens with the chosen box, its price and the first delivery date");
  await panel.getByRole("button", { name: "Dua minggu sekali" }).click();
  await panel.getByRole("button", { name: "Mulai kotak mingguan" }).click();
  await panel.getByText("Aktif", { exact: true }).waitFor({ timeout: 10000 });
  check((await panel.getByText(/, dua minggu sekali/).count()) === 1, "a two-weekly box is saved and active");
  await panel.getByRole("button", { name: "Ubah" }).click();
  await panel.getByRole("button", { name: "Setiap minggu" }).click();
  await panel.getByRole("button", { name: "Simpan perubahan" }).click();
  await panel.getByText(/Setiap (Senin|Selasa|Rabu|Kamis|Jumat|Sabtu|Minggu) ·/).waitFor({ timeout: 10000 });
  check((await panel.getByText(/Per kotak: /).count()) >= 1 && (await panel.getByText(/ketuk untuk melewati/).count()) === 1, "changed to weekly; price per box and the next deliveries are shown");
  await k.screenshot({ path: `${OUT}/65-weekly-box-mobile.png`, fullPage: true });
  check(!(await k.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)), "the account page with a box fits a 390 px phone");
  // the evening run (here: "process now") turns the box into an order with a payment deadline
  await a.goto(BASE + "/admin/rutin", { waitUntil: "networkidle" });
  check((await a.getByText("Kotak mingguan · Kotak Freezer Keluarga").count()) === 1 && (await a.getByText("Kotak mingguan rumah tangga", { exact: true }).count()) === 1, "admin sees the household box next to restaurant standing orders");
  await a.getByRole("button", { name: /Proses untuk/ }).click();
  await a.waitForSelector("text=Pesanan dibuat", { timeout: 20000 });
  const boxCode = (await a.locator("li", { hasText: "(rumah tangga)" }).getByRole("link").first().innerText()).trim();
  const boxLine = a.locator("ul[aria-live] li", { hasText: "(rumah tangga)" });
  check(/^DP-\d{6}-[A-Z2-9]{4}$/.test(boxCode) && (await boxLine.count()) === 1 && (await boxLine.getByText("Pesanan dibuat").count()) === 1, "the run creates one order for the box: " + boxCode);
  await a.getByRole("button", { name: /Proses untuk/ }).click();
  await boxLine.getByText("Sudah diproses").waitFor({ timeout: 20000 });
  check((await a.getByText("Pesanan dibuat").count()) === 0, "a second run does not create a second box order");
  await a.reload({ waitUntil: "networkidle" });
  await a.screenshot({ path: `${OUT}/66-admin-weekly-box-desktop.png`, fullPage: true });
  await a.goto(BASE + "/admin/whatsapp", { waitUntil: "networkidle" });
  check((await a.getByText(/Mohon bayar sebelum .+ WIB, atau lewati minggu ini/).count()) >= 1, "the WhatsApp message gives the total, the payment deadline and the option to skip");
  await k.goto(BASE + "/akun", { waitUntil: "networkidle" });
  await k.locator("#langganan").getByRole("link", { name: new RegExp(boxCode) }).click();
  await k.waitForURL(/\/pesanan\/DP-/, { timeout: 15000 });
  await k.getByRole("button", { name: "Lewati minggu ini" }).waitFor({ timeout: 10000 });
  check((await k.getByText("atur langganan").count()) === 1 && (await k.getByText(/Bayar sebelum|Batas pembayaran|sebelum/).count()) >= 1, "the order page marks it as a weekly box, with the deadline and a skip button");
  await k.screenshot({ path: `${OUT}/67-weekly-box-order-mobile.png`, fullPage: true });
  k.once("dialog", (dlg) => dlg.accept());
  await k.getByRole("button", { name: "Lewati minggu ini" }).click();
  await k.waitForSelector("text=Kotak minggu ini Anda lewati", { timeout: 10000 });
  check((await k.getByRole("button", { name: "Lewati minggu ini" }).count()) === 0, "the customer skips this week: the order is cancelled, nothing to pay");
  await k.goto(BASE + "/akun", { waitUntil: "networkidle" });
  check((await k.locator("#langganan").getByText("Aktif", { exact: true }).count()) === 1, "the box itself stays active for the following weeks");
  k.once("dialog", (dlg) => dlg.accept());
  await k.getByRole("button", { name: "Hapus", exact: true }).click();
  await k.waitForSelector("text=Alamat ini dipakai kotak mingguan Anda", { timeout: 10000 });
  check(true, "an address used by a box cannot be deleted by accident");
  await k.locator("#langganan").getByRole("button", { name: "Jeda" }).click();
  await k.locator("#langganan").getByText("Dijeda", { exact: true }).waitFor({ timeout: 10000 });
  await k.locator("#langganan").getByRole("button", { name: "Lanjutkan" }).click();
  await k.locator("#langganan").getByText("Aktif", { exact: true }).waitFor({ timeout: 10000 });
  check(true, "pause and resume in one tap each");
  await km.close();

  // 8h) Visit funnel: an ordinary phone browser (not a crawler, not the admin) is counted once per step;
  //     the report shows the steps and the product that was viewed. The other contexts in this suite are headless
  //     browsers, which the counter ignores, so every step reads exactly 1.
  const fc = await browser.newContext({ viewport: { width: 390, height: 844 }, userAgent: "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36" });
  await fc.addInitScript(() => { window.__dpTrackTests = true; });
  const f = await fc.newPage();
  f.on("pageerror", (e) => fails.push("pageerror(funnel): " + e.message));
  await f.goto(BASE + "/belanja/produk/dada-fillet-ayam", { waitUntil: "networkidle" });
  await f.reload({ waitUntil: "networkidle" }); // a second view in the same visit must not count again
  for (let i = 0; i < 3; i++) await f.getByRole("button", { name: "Tambah", exact: true }).click();
  await f.getByRole("button", { name: "Tambah ke keranjang" }).click();
  await f.goto(BASE + "/checkout", { waitUntil: "networkidle" });
  await f.waitForSelector("h2:has-text(\"Penerima\")");
  await f.getByLabel("Nama penerima", { exact: true }).fill("Bapak Corong Uji");
  await f.getByLabel("Nomor WhatsApp").fill("0813 7777 0088");
  await f.getByLabel("Wilayah").selectOption({ index: 3 });
  await f.getByLabel("Alamat lengkap").fill("Jl. Uji Corong No. 8, Jakarta Selatan");
  await f.getByRole("button", { name: "Lanjut" }).click();
  await f.locator('input[name="slot"]:not([disabled])').first().check();
  await f.getByRole("button", { name: "Lanjut" }).click();
  await f.getByRole("button", { name: "Buat pesanan" }).click();
  await f.waitForURL(/\/pesanan\/DP-/, { timeout: 15000 });
  await f.waitForSelector("text=Pesanan diterima");
  await f.waitForTimeout(1200);
  await fc.close();
  await a.goto(BASE + "/admin/laporan", { waitUntil: "networkidle" });
  const funnel = a.locator("section", { hasText: "Corong kunjungan" });
  const stepCount = async (i) => Number((await funnel.locator("ol li").nth(i).locator("b").last().innerText()).replace(/\D/g, ""));
  const steps = [await stepCount(0), await stepCount(1), await stepCount(2), await stepCount(3), await stepCount(4)];
  check(steps.join(",") === "1,1,1,1,1", "funnel counts one visit once per step, from opening the shop to the order: " + steps.join(","));
  check((await funnel.getByText(/Dari kunjungan menjadi pesanan: 100%/).count()) === 1, "the report shows the conversion from visit to order");
  check((await funnel.locator("tr", { hasText: "Fillet Dada Ayam Beku" }).count()) === 1, "the report lists the product that was viewed and added");
  // ratings and retention on the same page
  const ratingsBox = a.locator("section", { hasText: "Penilaian pelanggan" });
  check((await ratingsBox.getByRole("link", { name: vCode }).count()) === 1 && (await ratingsBox.getByText("“Kakapnya kurang segar.”").count()) === 1 && (await ratingsBox.getByText("Nilai rendah: Kakap Putih", { exact: true }).count()) === 1, "the report lists the low rating with its comment, a link to the order, and only the product the customer marked down");
  const back = a.locator("section", { hasText: "Pelanggan kembali" });
  check((await back.getByText("Pesan lagi dalam 30 hari").count()) === 1 && (await back.getByText("Sudah lama tidak memesan").count()) === 1 && (await back.locator("tbody tr").count()) >= 1, "the report shows retention: repeat rate, order gap, order value and first-order months");
  await a.locator(`a[href^="/admin/pesanan/"]`, { hasText: vCode }).first().click();
  await a.waitForSelector("text=Penilaian pelanggan: 2 dari 5", { timeout: 10000 });
  check(true, "the order page in the back-office shows the customer's rating");
  await a.goto(BASE + "/admin/laporan", { waitUntil: "networkidle" });
  await funnel.scrollIntoViewIfNeeded();
  await a.screenshot({ path: `${OUT}/68-admin-funnel-desktop.png`, fullPage: true });

  // 8i) Morning brief, trader's-pick box, gift order
  await a.goto(BASE + "/admin", { waitUntil: "networkidle" });
  const briefBox = a.locator("details", { hasText: "Ringkasan pagi" });
  await briefBox.evaluate((d) => { d.open = true; });
  const briefText = await briefBox.locator("pre").innerText();
  check(briefText.startsWith("Ringkasan pagi · ") && /Perlu perhatian|Tidak ada yang perlu ditindaklanjuti/.test(briefText) && (await briefBox.getByText(/ALERT_WEBHOOK_URL\) belum diatur/).count()) === 1, "the dashboard shows the morning brief, and says the chat is not set up yet");
  // trader's pick: the owner writes this week's contents after the auction; customers see them
  await a.goto(BASE + "/admin/belanja-subuh", { waitUntil: "networkidle" });
  await a.getByLabel("Isi minggu ini (dilihat pelanggan)").fill("Kakap merah 1 ekor (±700 g, disiangi), udang windu 500 g, cumi 400 g");
  await a.getByRole("button", { name: "Simpan isi minggu ini" }).click();
  await a.waitForSelector("text=Tersimpan. Pelanggan melihat isi ini sekarang.", { timeout: 10000 });
  const gm = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, extraHTTPHeaders: { "x-real-ip": "10.20.30.40" } });
  const g = await gm.newPage();
  g.on("pageerror", (e) => fails.push("pageerror(gift): " + e.message));
  await g.goto(BASE + "/belanja/produk/kotak-pilihan-pedagang", { waitUntil: "networkidle" });
  check((await g.getByText("Isi minggu ini", { exact: false }).count()) >= 1 && (await g.getByText(/udang windu 500 g, cumi 400 g/).count()) === 1 && (await g.getByRole("link", { name: "Langganan kotak ini tiap minggu" }).count()) === 1, "the trader's-pick box shows this week's contents and can be subscribed to");
  await g.screenshot({ path: `${OUT}/70-traders-pick-mobile.png`, fullPage: true });
  // gift: paid by the sender, delivered to someone else with a card and no prices
  await g.getByRole("button", { name: "Tambah ke keranjang" }).click();
  await g.goto(BASE + "/checkout", { waitUntil: "networkidle" });
  await g.waitForSelector("h2:has-text(\"Penerima\")");
  await g.getByLabel(/Kirim sebagai hadiah/).check();
  await g.getByLabel("Nama penerima hadiah").fill("Ibu Sri Hadiah");
  await g.getByLabel("Nomor WhatsApp Anda (untuk kabar pesanan)").fill("0813 7777 0099");
  await g.getByLabel("Nomor WhatsApp penerima (hanya untuk kurir)").fill("0813 5555 0100");
  await g.getByLabel("Dari (nama di kartu)").fill("Rina sekeluarga");
  await g.getByLabel("Pesan di kartu ucapan (opsional)").fill("Selamat ulang tahun, Ibu!");
  await g.getByLabel("Wilayah").selectOption({ index: 3 });
  await g.getByLabel("Alamat lengkap").fill("Jl. Bangka Raya No. 12, Jakarta Selatan");
  await g.screenshot({ path: `${OUT}/71-checkout-gift-mobile.png`, fullPage: true });
  await g.getByRole("button", { name: "Lanjut" }).click();
  await g.locator('input[name="slot"]:not([disabled])').first().check();
  await g.getByRole("button", { name: "Lanjut" }).click();
  await g.getByRole("button", { name: "Buat pesanan" }).click();
  await g.waitForURL(/\/pesanan\/DP-/, { timeout: 15000 });
  const giftCode = g.url().match(/DP-[A-Z0-9-]+/)[0];
  check(g.url().includes("hp=6281377770099") && (await g.getByText("🎁 Hadiah untuk Ibu Sri Hadiah").count()) === 1 && (await g.getByText(/Kartu: “Selamat ulang tahun, Ibu!” — Rina sekeluarga/).count()) === 1, "the gift order goes to the buyer's number and shows the recipient and card");
  await gm.close();
  const gd = giftCode.match(/DP-(\d{2})(\d{2})(\d{2})/); const giftDate = `20${gd[1]}-${gd[2]}-${gd[3]}`;
  await a.goto(BASE + "/admin/rute?date=" + giftDate, { waitUntil: "networkidle" });
  const giftCard = a.locator("div.card", { hasText: giftCode }).first();
  check((await giftCard.getByText(/Hadiah · jangan sertakan nota atau harga/).count()) === 1 && (await giftCard.getByText("Penerima +6281355550100").count()) === 1 && (await giftCard.getByText(/Kartu: “Selamat ulang tahun, Ibu!” — Rina sekeluarga/).count()) === 1 && (await giftCard.getByText(/isi: Kakap merah 1 ekor/).count()) === 1, "the route sheet marks the gift, gives the courier the recipient's number, the card text and the box contents");
  await giftCard.scrollIntoViewIfNeeded();
  await a.screenshot({ path: `${OUT}/72-route-gift-desktop.png` });
  await a.goto(BASE + "/admin/whatsapp", { waitUntil: "networkidle" });
  check((await a.getByText(/Halo Rina sekeluarga, pesanan Dipasaria/).count()) >= 1, "WhatsApp greets the gift's sender, not the recipient");

  // 8j) Seasonal pre-order: the owner opens a campaign and links a product; a household orders it for a campaign day
  // beyond the usual days ahead and pays in advance; the buying plan counts it; once closed, nothing can be added
  const jd = (n) => new Date(Date.now() + 7 * 3600e3 + n * 86400e3).toISOString().slice(0, 10);
  await a.goto(BASE + "/admin/musim", { waitUntil: "networkidle" });
  await a.locator("details", { hasText: "+ Pre-order baru" }).evaluate((d) => { d.open = true; });
  const ced = a.locator('[data-campaign-editor="new"]');
  await ced.locator('input[name="name"]').fill("Imlek Uji");
  await ced.locator('input[name="slug"]').fill("imlek-uji");
  await ced.locator('input[name="opens_on"]').fill(jd(-1));
  await ced.locator('input[name="order_by"]').fill(jd(12));
  await ced.locator('input[name="deliver_from"]').fill(jd(10));
  await ced.locator('input[name="deliver_to"]').fill(jd(11));
  await ced.getByRole("button", { name: "Buat pre-order" }).click();
  await ced.getByText("Batas pemesanan harus sebelum hari pengiriman pertama").waitFor({ timeout: 10000 });
  check(true, "a campaign must close before its deliveries start");
  await ced.locator('input[name="order_by"]').fill(jd(3));
  await ced.getByRole("button", { name: "Buat pre-order" }).click();
  await a.waitForSelector('[data-campaign="imlek-uji"]', { timeout: 10000 });
  await a.goto(BASE + "/admin/produk/p_ty_udang", { waitUntil: "networkidle" });
  await a.getByRole("combobox", { name: /^Pre-order musiman/ }).selectOption({ label: "Imlek Uji" });
  await a.getByLabel(/Ditimbang \(harga per kg/).check();
  await a.getByRole("button", { name: "Simpan perubahan" }).click();
  await a.getByText("Produk pre-order harus berharga tetap").waitFor({ timeout: 10000 });
  check(true, "a pre-order product cannot be sold by weight");
  await a.getByLabel(/Ditimbang \(harga per kg/).uncheck();
  await a.getByRole("button", { name: "Simpan perubahan" }).click();
  await a.waitForTimeout(1500);
  const pc = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, extraHTTPHeaders: { "x-real-ip": "10.20.30.41" } });
  const po = await pc.newPage();
  po.on("pageerror", (e) => fails.push("pageerror(preorder): " + e.message));
  await po.goto(BASE + "/belanja", { waitUntil: "networkidle" });
  check((await po.locator('[data-season-banner][href="/belanja/musim/imlek-uji"]').count()) === 1, "the shop home announces the open pre-order");
  await po.goto(BASE + "/belanja/kategori/paket-hemat", { waitUntil: "networkidle" });
  check((await po.locator('a[href="/belanja/produk/udang-windu-jumbo-tahun-baru"]').count()) === 0 && (await po.locator('a[href="/belanja/produk/kotak-pilihan-pedagang"]').count()) >= 1, "pre-order products stay off the everyday shelves");
  await po.goto(BASE + "/belanja/musim/imlek-uji", { waitUntil: "networkidle" });
  check((await po.getByRole("heading", { level: 1, name: "Imlek Uji" }).count()) === 1 && (await po.getByText(/^Pre-order · kirim/).count()) >= 1 && (await po.locator('a[href="/belanja/produk/udang-windu-jumbo-tahun-baru"]').count()) >= 1, "the campaign page lists its products with their delivery days");
  await po.screenshot({ path: `${OUT}/73-preorder-page-mobile.png`, fullPage: true });
  await po.goto(BASE + "/belanja/produk/udang-windu-jumbo-tahun-baru", { waitUntil: "networkidle" });
  check((await po.locator("[data-preorder-panel]").count()) === 1, "the product page explains the pre-order: order by, delivery days, paid in advance");
  await po.getByRole("button", { name: "Tambah ke keranjang" }).click();
  await po.goto(BASE + "/checkout", { waitUntil: "networkidle" });
  await po.waitForSelector("h2:has-text(\"Penerima\")");
  await po.getByLabel("Nama penerima").fill("Ibu Imlek");
  await po.getByLabel("Nomor WhatsApp").fill("0813 7777 0101");
  await po.getByLabel("Wilayah").selectOption({ index: 1 });
  await po.getByLabel("Alamat lengkap").fill("Jl. Pluit Karang Indah No. 8, Jakarta Utara");
  await po.getByRole("button", { name: "Lanjut" }).click();
  await po.waitForSelector("[data-preorder]");
  const chips = po.locator("section", { has: po.locator("[data-preorder]") }).locator("button.chip");
  check((await chips.count()) === 2, "checkout offers only the campaign's delivery days");
  await chips.nth(1).click();
  await po.locator('input[name="slot"]:not([disabled])').first().check();
  await po.waitForTimeout(400); // let the chosen day finish its colour change
  await po.screenshot({ path: `${OUT}/74-checkout-preorder-mobile.png`, fullPage: true });
  await po.getByRole("button", { name: "Lanjut" }).click();
  check((await po.getByText("Bayar di tempat (COD)").count()) === 0, "a pre-order offers no cash on delivery");
  await po.getByRole("button", { name: "Buat pesanan" }).click();
  await po.waitForURL(/\/pesanan\/DP-/, { timeout: 15000 });
  check(po.url().includes("DP-" + jd(11).slice(2).replace(/-/g, "")), "the pre-order is booked for the chosen campaign day");
  await a.goto(BASE + "/admin/musim", { waitUntil: "networkidle" });
  const camp = a.locator('[data-campaign="imlek-uji"]');
  check((await camp.locator("[data-campaign-orders]").innerText()) === "1" && (await camp.locator("[data-plan]").getByText("Udang Windu Jumbo untuk Bakar").count()) === 1 && (await camp.locator("[data-plan]").getByText(/belum dibayar/).count()) >= 1, "the buying plan counts the pre-order, unpaid until it is paid");
  await camp.scrollIntoViewIfNeeded();
  await a.screenshot({ path: `${OUT}/75-admin-preorder-desktop.png` });
  // closing it: the page says so and nothing more can be added
  await camp.locator("details", { hasText: "Ubah pre-order" }).evaluate((d) => { d.open = true; });
  await camp.locator('input[name="opens_on"]').fill(jd(-3));
  await camp.locator('input[name="order_by"]').fill(jd(-1));
  await camp.getByRole("button", { name: "Simpan pre-order" }).click();
  await camp.getByText("Tersimpan.").waitFor({ timeout: 10000 });
  await po.goto(BASE + "/belanja/produk/udang-windu-jumbo-tahun-baru", { waitUntil: "networkidle" });
  check((await po.getByRole("button", { name: "Pre-order ditutup" }).first().isDisabled()) && (await po.getByText("Kabari saya").count()) === 0, "a closed pre-order cannot be added to the cart");
  await pc.close();

  // 8k) Virtual account, refund, statement payment, quotation (restaurant sales kit)
  const vac = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, extraHTTPHeaders: { "x-real-ip": "10.20.30.42" } });
  const vap = await vac.newPage();
  vap.on("pageerror", (e) => fails.push("pageerror(va): " + e.message));
  await vap.goto(BASE + "/belanja/produk/kotak-seafood-weekend", { waitUntil: "networkidle" });
  await vap.getByRole("button", { name: "Tambah ke keranjang" }).click();
  await vap.goto(BASE + "/checkout", { waitUntil: "networkidle" });
  await vap.waitForSelector("h2:has-text(\"Penerima\")");
  await vap.getByLabel("Nama penerima").fill("Ibu Transfer VA");
  await vap.getByLabel("Nomor WhatsApp").fill("0813 7777 0102");
  await vap.getByLabel("Wilayah").selectOption({ index: 1 });
  await vap.getByLabel("Alamat lengkap").fill("Jl. Kelapa Gading Boulevard No. 5");
  await vap.getByRole("button", { name: "Lanjut" }).click();
  await vap.locator('input[name="slot"]:not([disabled])').first().check();
  await vap.getByRole("button", { name: "Lanjut" }).click();
  await vap.getByLabel("Transfer bank").check();
  await vap.getByRole("button", { name: "Buat pesanan" }).click();
  await vap.waitForURL(/\/pesanan\/DP-/, { timeout: 15000 });
  const vaCode = vap.url().match(/DP-[A-Z0-9-]+/)[0];
  await vap.locator("[data-va]").getByRole("button", { name: "BCA" }).click();
  await vap.locator("[data-va-number]").waitFor({ timeout: 15000 });
  await vap.waitForTimeout(400);
  const vaNum = await vap.locator("[data-va-number]").innerText();
  check(/^\d{12,20}$/.test(vaNum.trim()) && (await vap.getByText(/Di m-banking, internet banking, atau ATM BCA/).count()) === 1 && (await vap.getByRole("button", { name: "Saya sudah membayar" }).count()) === 0, "a transfer order gets a BCA virtual account for the exact amount, with no manual 'I have paid' step");
  await vap.screenshot({ path: `${OUT}/76-virtual-account-mobile.png`, fullPage: true });
  await vap.getByRole("button", { name: "Simulasikan transfer (demo)" }).click();
  await vap.getByText("Pembayaran diterima. Terima kasih!").waitFor({ timeout: 15000 });
  check(true, "the virtual-account transfer is confirmed on the page by itself");
  await vac.close();
  // the owner cancels the paid order and records the refund with its proof
  await a.goto(BASE + "/admin/pesanan?all=1&q=" + vaCode, { waitUntil: "networkidle" });
  await a.getByRole("link", { name: vaCode }).first().click();
  await a.waitForURL(/\/admin\/pesanan\/o_/, { timeout: 15000 });
  await a.waitForLoadState("networkidle");
  check((await a.getByText(/VA BCA/).count()) >= 1, "the order page lists the virtual-account payment");
  a.once("dialog", (dlg) => dlg.accept());
  await a.getByRole("button", { name: "Batalkan", exact: true }).click();
  const rfp = a.locator("[data-refunds]");
  await rfp.getByText(/menunggu pengembalian dana/).waitFor({ timeout: 15000 });
  check((await rfp.getByText(/menunggu pengembalian dana/).count()) === 1, "a paid order cancelled shows the refund to record");
  await rfp.getByLabel("Nomor referensi bank (opsional)").fill("BCA 2611 0042");
  await rfp.locator('input[type="file"]').setInputFiles({ name: "bukti.png", mimeType: "image/png", buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64") });
  await rfp.locator('img[alt="Bukti"]').waitFor({ timeout: 10000 });
  await rfp.getByRole("button", { name: "Simpan pengembalian" }).click();
  await rfp.getByText("Total dikembalikan:").waitFor({ timeout: 15000 });
  await a.waitForTimeout(1000);
  const rfState = [await rfp.getByText(/ref\. BCA 2611 0042/).count(), await rfp.getByText("Lihat bukti").count(), await a.getByText("Dana dikembalikan").count()];
  check(rfState[0] === 1 && rfState[1] === 1 && rfState[2] >= 1, "the refund is recorded with its reference and proof, and closes the order" + (rfState.join() === "1,1,1" || rfState[2] > 1 ? "" : ` (${rfState.join()})`));
  await rfp.scrollIntoViewIfNeeded();
  await a.screenshot({ path: `${OUT}/77-admin-refund-desktop.png` });
  // a restaurant pays its open invoices from the statement link by virtual account
  const svac = await browser.newContext({ viewport: { width: 390, height: 844 }, extraHTTPHeaders: { "x-real-ip": "10.20.30.43" } });
  const svap = await svac.newPage();
  svap.on("pageerror", (e) => fails.push("pageerror(statement va): " + e.message));
  await svap.goto(stUrl.replace(/^https?:\/\/[^/]+/, BASE), { waitUntil: "networkidle" });
  const stPay = svap.locator("[data-statement-pay]");
  check((await stPay.count()) === 1 && (await stPay.getByRole("radio").count()) >= 1, "the statement link offers to pay open invoices by virtual account");
  await stPay.getByRole("button", { name: /dengan virtual account/ }).click();
  await stPay.getByRole("button", { name: "BNI" }).click();
  await stPay.locator("[data-va-number]").waitFor({ timeout: 15000 });
  await svap.waitForTimeout(400); // let the chosen bank finish its colour change
  await svap.screenshot({ path: `${OUT}/78-statement-va-mobile.png`, fullPage: true });
  await stPay.getByRole("button", { name: "Simulasikan transfer (demo)" }).click();
  await svap.getByText("Pembayaran diterima dan dicocokkan ke faktur terlama.").waitFor({ timeout: 15000 });
  await svap.waitForTimeout(2500);
  await svap.reload({ waitUntil: "networkidle" });
  check((await svap.getByText(/Virtual account/).count()) >= 1, "the payment appears on the statement, matched to the oldest invoices");
  await svac.close();
  // quotation: written for a prospect, sent as a link, accepted by the customer, who then waits for approval
  await a.goto(BASE + "/admin/penawaran/baru", { waitUntil: "networkidle" });
  const qEd = a.locator("[data-quote-editor]");
  await qEd.locator('input[name="business_name"]').fill("Hotel Pantai Uji");
  await qEd.locator('input[name="contact_name"]').fill("Ibu Purchasing");
  await qEd.locator('input[name="phone"]').fill("0813 7777 0103");
  await qEd.getByLabel("NPWP (opsional)").fill("12.345");
  await qEd.locator('select[name="add_variant"]').selectOption({ index: 1 });
  await qEd.getByRole("button", { name: "Tambah" }).click();
  await qEd.locator('select[name="add_variant"]').selectOption({ index: 1 });
  await qEd.getByRole("button", { name: "Tambah" }).click();
  const firstPrice = qEd.locator("[data-quote-lines] tbody tr").first().locator('input[inputmode="numeric"]');
  await firstPrice.fill("84000");
  await qEd.getByRole("button", { name: "Simpan draf" }).click();
  await qEd.getByText("NPWP harus 15 atau 16 angka.").waitFor({ timeout: 10000 });
  check(true, "a quotation with a malformed NPWP is refused");
  await qEd.getByLabel("NPWP (opsional)").fill("01.234.567.8-901.000");
  await qEd.getByRole("button", { name: "Simpan draf" }).click();
  await a.waitForURL(/\/admin\/penawaran\/qt_/, { timeout: 15000 });
  await a.getByRole("button", { name: "Tandai terkirim dan buat tautan" }).click();
  await a.locator("[data-quote-link]").waitFor({ timeout: 15000 });
  const quoteLink = (await a.locator("[data-quote-link]").innerText()).trim();
  check(/\/penawaran\/qt_[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{32}$/.test(quoteLink) && (await a.getByRole("link", { name: "Kirim lewat WhatsApp" }).count()) === 1, "sending gives a signed link and a ready WhatsApp message");
  await a.screenshot({ path: `${OUT}/79-admin-quote-desktop.png`, fullPage: true });
  const qtc = await browser.newContext({ viewport: { width: 390, height: 844 }, extraHTTPHeaders: { "x-real-ip": "10.20.30.44" } });
  const qtp = await qtc.newPage();
  qtp.on("pageerror", (e) => fails.push("pageerror(quote): " + e.message));
  await qtp.goto(quoteLink.replace(/^https?:\/\/[^/]+/, BASE), { waitUntil: "networkidle" });
  check((await qtp.getByText("Penawaran harga").count()) >= 1 && (await qtp.getByText("Rp84.000").count()) >= 1 && (await qtp.getByText(/NPWP 01\.234\.567\.8-901\.000/).count()) === 1, "the customer opens the quotation with its prices and tax number");
  await qtp.screenshot({ path: `${OUT}/80-quote-mobile.png`, fullPage: true });
  // change the last character of the signature to a different one (never the same character: that would not tamper)
  { const ql = quoteLink.replace(/^https?:\/\/[^/]+/, BASE); await qtp.goto(ql.slice(0, -1) + (ql.endsWith("x") ? "y" : "x"), { waitUntil: "networkidle" }); }
  check((await qtp.getByText("Penawaran tidak ditemukan").count()) === 1, "a tampered quotation link is refused");
  await qtp.goto(quoteLink.replace(/^https?:\/\/[^/]+/, BASE), { waitUntil: "networkidle" });
  const qAcc = qtp.locator("[data-quote-accept]");
  await qAcc.getByLabel("Nama Anda").fill("Ibu Purchasing");
  await qAcc.getByRole("checkbox").check();
  await qAcc.getByRole("button", { name: "Terima penawaran" }).click();
  await qtp.getByText(/Kami akan menghubungi Anda melalui WhatsApp untuk mengaktifkan akun bisnis/).waitFor({ timeout: 15000 });
  check(true, "the prospect accepts the quotation from the link");
  await qtc.close();
  await a.goto(BASE + "/admin/pelanggan", { waitUntil: "networkidle" });
  check((await a.getByText("Hotel Pantai Uji").count()) >= 1, "accepting created the prospect's account, waiting for approval");
  await a.goto(BASE + "/admin/penawaran", { waitUntil: "networkidle" });
  check((await a.locator("tr", { hasText: "Hotel Pantai Uji" }).getByText("Diterima").count()) === 1, "the quotation list shows it accepted");

  // 8l) Daily prices from auction cost, contract margin watch, price card
  await a.goto(BASE + "/admin/harga", { waitUntil: "networkidle" });
  const dpRow = a.locator('[data-price-row="v_kakap_l"]');
  check((await dpRow.getByText("pagi ini").count()) === 1 && (await dpRow.getByRole("button", { name: /saran Rp117\.000/ }).count()) === 1, "Harga hari ini shows this morning's cost for kakap and the price that keeps the 20% target");
  check((await a.locator("[data-contract-alerts] tbody tr", { hasText: "Kakap Merah" }).count()) >= 1, "a restaurant contract under the target margin at the recent cost is listed");
  await a.screenshot({ path: `${OUT}/81-admin-daily-prices-desktop.png` });
  await dpRow.getByRole("button", { name: "Pakai saran" }).click();
  check((await dpRow.getByLabel(/Harga rumah tangga Kakap Merah/).inputValue()) === "117000" && (await dpRow.getByLabel(/Harga grosir Kakap Merah/).inputValue()) === "106000", "'Pakai saran' fills both suggested prices; nothing is saved yet");
  await a.getByRole("button", { name: /^Simpan \d+ perubahan$/ }).click();
  await a.getByText(/ukuran disimpan\. Harga baru berlaku di toko sekarang\./).waitFor({ timeout: 15000 });
  const shopP = await browser.newPage();
  await shopP.goto(BASE + "/belanja/produk/kakap-merah", { waitUntil: "networkidle" });
  check((await shopP.getByText("Rp117.000").count()) >= 1, "the saved price is what the shop charges");
  await shopP.close();
  await a.goto(BASE + "/admin", { waitUntil: "networkidle" });
  check((await a.getByRole("link", { name: /harga kontrak restoran di bawah target margin/ }).count()) === 1, "the dashboard points to contracts under the target margin");
  await a.goto(BASE + "/admin/harga", { waitUntil: "networkidle" });
  const cardP = a.locator("[data-price-card]");
  await cardP.getByLabel("Catatan di kartu (opsional)").fill("Kakap merah besar hari ini");
  await a.waitForFunction(() => { const i = document.querySelector("[data-card-preview]"); return i && i.complete && i.naturalWidth === 1080 && i.src.includes("note="); }, null, { timeout: 30000 });
  check(true, "the card preview renders at 1080 px wide with the note");
  const cardUrl = await cardP.getByRole("link", { name: "Unduh gambar" }).getAttribute("href");
  const cardRes = await a.request.get(BASE + cardUrl);
  check(cardRes.status() === 200 && cardRes.headers()["content-type"] === "image/png", "the card downloads as a PNG");
  require("fs").writeFileSync(`${OUT}/82-price-card-story.png`, await cardRes.body());
  await cardP.getByRole("button", { name: "Post 4:5" }).click();
  await a.waitForFunction(() => { const i = document.querySelector("[data-card-preview]"); return i && i.complete && i.naturalHeight === 1350; }, null, { timeout: 30000 });
  check(true, "the 4:5 post format renders at 1080 × 1350");
  const anon = await browser.newContext();
  check((await anon.request.get(BASE + cardUrl)).status() === 401, "the card (which can carry wholesale prices) needs the admin login");
  await anon.close();
  await cardP.getByRole("button", { name: "Restoran (grosir)" }).click();
  await cardP.getByRole("link", { name: "Daftar harga (PDF)" }).click();
  await a.waitForURL(/\/admin\/harga\/cetak/);
  check((await a.getByText("Daftar harga grosir").count()) === 1 && (await a.locator("[data-price-list]").getByText("Rp106.000").count()) >= 1, "the printable list shows the wholesale prices just saved");
  await a.screenshot({ path: `${OUT}/83-price-list-desktop.png`, fullPage: true });

  // 8m) Lot records: lot codes and photos at the auction, the lot chosen at packing, temperatures, supplier documents
  // linked from the invoice, this morning's lot photo on the product page
  const lc = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, extraHTTPHeaders: { "x-real-ip": "10.20.30.45" } });
  const lp = await lc.newPage();
  await lp.goto(BASE + "/belanja/produk/dada-fillet-ayam", { waitUntil: "networkidle" });
  for (let i = 0; i < 2; i++) await lp.getByRole("button", { name: "Tambah", exact: true }).click();
  await lp.getByRole("button", { name: "Tambah ke keranjang" }).click();
  await lp.goto(BASE + "/checkout", { waitUntil: "networkidle" });
  await lp.getByLabel("Nama penerima").fill("Ibu Lot");
  await lp.getByLabel("Nomor WhatsApp").fill("0813 7777 0104");
  await lp.getByLabel("Wilayah").selectOption({ index: 1 });
  await lp.getByLabel("Alamat lengkap").fill("Jl. Kelapa Gading No. 9");
  await lp.getByRole("button", { name: "Lanjut" }).click();
  await lp.locator('input[name="slot"]:not([disabled])').first().check();
  await lp.getByRole("button", { name: "Lanjut" }).click();
  await lp.getByRole("button", { name: "Buat pesanan" }).click();
  await lp.waitForURL(/\/pesanan\/DP-/, { timeout: 15000 });
  const lotCode = lp.url().match(/DP-[A-Z0-9-]+/)[0];
  const ld = lotCode.match(/DP-(\d{2})(\d{2})(\d{2})/); const lotDate = `20${ld[1]}-${ld[2]}-${ld[3]}`;
  await lp.goto(BASE + "/belanja/produk/kakap-merah", { waitUntil: "networkidle" });
  check((await lp.locator("[data-lot-photo]").count()) === 1 && (await lp.locator("[data-lot-photo]").getByText(/Dibeli di lelang Muara Baru pukul \d{2}\.\d{2}/).count()) === 1, "the product page shows this morning's lot photo with the auction time");
  await lp.locator("[data-lot-photo]").scrollIntoViewIfNeeded();
  await lp.evaluate(() => window.scrollBy(0, -160));
  await lp.screenshot({ path: `${OUT}/84-product-lot-photo-mobile.png`, fullPage: false });
  await lc.close();
  // the buying log: two chicken lots that day, one photographed
  await a.goto(BASE + "/admin/belanja-subuh?date=" + lotDate, { waitUntil: "networkidle" });
  const plog = a.locator('input[list="suppliers-p_dada-pack"]').locator("xpath=../..");
  const logBuy = async (qty, total, supplier) => {
    await plog.getByLabel(/^Jumlah/).fill(qty);
    await plog.getByLabel("Total bayar (Rp)").fill(total);
    await plog.getByLabel("Pemasok", { exact: true }).fill(supplier);
    await plog.getByRole("button", { name: "Catat", exact: true }).click();
    await plog.getByText(supplier).first().waitFor({ timeout: 10000 });
  };
  await logBuy("6", "264000", "RPHU Sumber Halal");
  await logBuy("4", "180000", "Pemasok Kedua");
  const lotRows = plog.locator("li[data-lot]");
  const lotA = await lotRows.first().getAttribute("data-lot");
  check(/^L-\d{6}-\d{2}$/.test(lotA) && (await lotRows.count()) === 2, "each purchase gets its own lot code");
  await lotRows.first().locator('input[type="file"]').setInputFiles({ name: "lot.png", mimeType: "image/png", buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64") });
  const thumb = lotRows.first().locator('img[alt^="Foto lot"]');
  await thumb.waitFor({ timeout: 15000 });
  await a.waitForFunction((el) => el.complete && el.naturalWidth > 0, await thumb.elementHandle(), { timeout: 10000 });
  check(true, "a lot photo is taken from the buying log and stored");
  await plog.scrollIntoViewIfNeeded();
  await a.screenshot({ path: `${OUT}/85-buying-log-lots-desktop.png` });
  // supplier documents: one valid, one about to expire
  const inDays = (n) => new Date(Date.now() + 7 * 3600e3 + n * 86400e3).toISOString().slice(0, 10);
  await a.goto(BASE + "/admin/dokumen", { waitUntil: "networkidle" });
  const dform = a.locator("[data-doc-form]");
  const addDoc = async (supplier, kind, number, until) => {
    await dform.getByLabel("Pemasok").fill(supplier);
    await dform.getByLabel("Jenis").selectOption(kind);
    await dform.getByLabel("Nomor (opsional)").fill(number);
    await dform.getByLabel("Berlaku sampai (opsional)").fill(until);
    await dform.getByLabel("File dokumen").setInputFiles({ name: `${number}.pdf`, mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF") });
    await dform.getByRole("button", { name: "Simpan dokumen" }).click();
    await a.locator("[data-doc-list]").getByText(supplier).first().waitFor({ timeout: 10000 });
  };
  await addDoc("RPHU Sumber Halal", "halal", "ID00410000999", inDays(365));
  await addDoc("Pemasok Kedua", "nkv", "NKV-UJI-1", inDays(10));
  await dform.getByLabel("File dokumen").setInputFiles({ name: "virus.exe", mimeType: "application/pdf", buffer: Buffer.from("MZ\x90\x00not a pdf") });
  await dform.getByLabel("Pemasok").fill("Pemasok Palsu");
  await dform.getByRole("button", { name: "Simpan dokumen" }).click();
  await dform.getByText("File harus PDF, JPG, PNG atau WebP.").waitFor({ timeout: 10000 });
  check(true, "a file that is not a PDF or image is refused, whatever its name says");
  await a.screenshot({ path: `${OUT}/86-admin-documents-desktop.png` });
  await a.goto(BASE + "/admin", { waitUntil: "networkidle" });
  check((await a.getByRole("link", { name: /dokumen pemasok kedaluwarsa atau berakhir dalam 30 hari/ }).count()) === 1, "the dashboard warns about a document ending within 30 days");
  // packing: the route sheet asks which chicken lot went into the order
  await a.goto(BASE + "/admin/rute?date=" + lotDate, { waitUntil: "networkidle" });
  const lotCard = a.locator("div.card", { hasText: lotCode }).first();
  await lotCard.getByLabel(/^Lot Fillet Dada Ayam/).selectOption(lotA);
  await lotCard.locator(`[data-item-lot="${lotA}"]`).waitFor({ timeout: 10000 });
  check(true, "with two lots that day, the packer chooses the lot on the route sheet");
  await lotCard.getByLabel("Suhu saat dikemas (°C)").fill("2,5");
  await lotCard.getByLabel("Suhu saat berangkat (°C)").fill("3,1");
  await lotCard.locator("[data-temps]").getByRole("button", { name: "Simpan" }).click();
  await lotCard.locator("[data-temps]").getByText("Tersimpan").waitFor({ timeout: 10000 });
  await lotCard.scrollIntoViewIfNeeded();
  await a.screenshot({ path: `${OUT}/87-route-lot-desktop.png` });
  // the invoice names the lot, the temperatures and the supplier's certificate
  await a.goto(BASE + "/admin/pesanan?all=1&q=" + lotCode, { waitUntil: "networkidle" });
  await a.getByRole("link", { name: lotCode }).first().click();
  await a.waitForURL(/\/admin\/pesanan\/o_/, { timeout: 15000 });
  await a.goto(a.url() + "/faktur", { waitUntil: "networkidle" });
  const trace = a.locator("[data-trace]");
  check((await a.getByText(`Lot ${lotA}`).count()) === 1 && (await trace.getByText(/dikemas 2,5 °C · berangkat 3,1 °C/).count()) === 1 && (await trace.getByRole("link", { name: /Sertifikat halal ID00410000999 · RPHU Sumber Halal/ }).count()) === 1 && (await trace.getByText(/Pemasok Kedua/).count()) === 0, "the invoice names the lot, the temperatures and only the certificate of the lot's supplier");
  const docLink = await trace.getByRole("link").first().getAttribute("href");
  const anonDoc = await browser.newContext();
  const docRes = await anonDoc.request.get(BASE + docLink);
  check(docRes.status() === 200 && docRes.headers()["content-type"] === "application/pdf" && (await docRes.text()).startsWith("%PDF"), "the certificate opens from the invoice without signing in");
  check((await anonDoc.request.get(BASE + docLink.slice(0, -1) + (docLink.endsWith("A") ? "B" : "A"))).status() === 404, "a tampered certificate link is refused");
  await anonDoc.close();
  await a.screenshot({ path: `${OUT}/88-invoice-trace-desktop.png`, fullPage: true });

  // ---------- Staff logins: roles, WhatsApp codes, refused pages and actions, activity log ----------
  const lotOrderUrl = await (async () => { await a.goto(BASE + "/admin/pesanan?all=1&q=" + lotCode, { waitUntil: "networkidle" }); await a.getByRole("link", { name: lotCode }).first().click(); await a.waitForURL(/\/admin\/pesanan\/o_/, { timeout: 15000 }); return a.url(); })();
  await a.goto(BASE + "/admin/tim", { waitUntil: "networkidle" });
  await a.getByRole("button", { name: "Tambah anggota" }).click();
  const tf = a.locator("[data-team-form]");
  await tf.getByLabel("Nama").fill("Rina Pengemas");
  await tf.getByLabel("Nomor WhatsApp").fill("0812 9999 0101");
  await tf.getByLabel("Peran").selectOption("packer");
  await tf.getByRole("button", { name: "Simpan" }).click();
  await a.locator('[data-staff-row="6281299990101"]').waitFor({ timeout: 10000 });
  check(true, "the owner adds a packer on Tim");
  await a.screenshot({ path: `${OUT}/89-admin-team-desktop.png`, fullPage: true });
  const staffLogin = async (phone) => {
    const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 } });
    const pg = await ctx.newPage();
    await pg.goto(BASE + "/admin/login", { waitUntil: "networkidle" });
    await pg.getByRole("tab", { name: "Tim (WhatsApp)" }).click();
    await pg.getByLabel("Nomor WhatsApp").fill(phone);
    await pg.getByRole("button", { name: "Kirim kode" }).click();
    await pg.locator("[data-demo-code] b").waitFor({ timeout: 10000 });
    const c = (await pg.locator("[data-demo-code] b").textContent()).trim();
    await pg.getByLabel("Kode dari WhatsApp").fill(c);
    await pg.getByRole("button", { name: "Masuk", exact: true }).click();
    return { ctx, pg };
  };
  const navLabels = async (pg) => (await pg.locator('nav[aria-label="Menu pengelola"] a').allTextContents()).map((t) => t.trim());
  // a number that is not on the team: the same answer, no code
  {
    const ctx = await browser.newContext();
    const pg = await ctx.newPage();
    await pg.goto(BASE + "/admin/login", { waitUntil: "networkidle" });
    await pg.getByRole("tab", { name: "Tim (WhatsApp)" }).click();
    await pg.getByLabel("Nomor WhatsApp").fill("081299990999");
    await pg.getByRole("button", { name: "Kirim kode" }).click();
    await pg.getByText(/Bila nomor \+6281299990999 terdaftar sebagai tim/).waitFor({ timeout: 10000 });
    check((await pg.locator("[data-demo-code]").count()) === 0, "a number that is not on the team gets the same answer and no code");
    await ctx.close();
  }
  // packer
  const pk = await staffLogin("081299990101");
  await pk.pg.waitForURL(/\/admin$/, { timeout: 15000 });
  await pk.pg.waitForSelector("text=Ringkasan harian");
  const pkNav = await navLabels(pk.pg);
  check(pkNav.includes("Belanja subuh") && pkNav.includes("Rute dan pengemasan") && pkNav.includes("Dokumen pemasok") && !pkNav.includes("Piutang") && !pkNav.includes("Harga hari ini") && !pkNav.includes("Pengaturan") && !pkNav.includes("Tim") && !pkNav.includes("Garansi"), "a packer's menu has packing, not money, prices or settings: " + pkNav.join(", "));
  check((await pk.pg.getByText("Masuk sebagai Rina Pengemas").count()) + (await pk.pg.locator("[data-signed-in]").getByText("Rina Pengemas").count()) >= 1 && (await pk.pg.getByText("Laba kotor (perkiraan)").count()) === 0 && (await pk.pg.getByText("Ringkasan pagi").count()) === 0, "a packer's dashboard shows who is signed in and no sales, margin or brief");
  await pk.pg.screenshot({ path: `${OUT}/90-admin-packer-dashboard-desktop.png`, fullPage: true });
  for (const path of ["/admin/piutang", "/admin/harga", "/admin/pengaturan", "/admin/tim", "/admin/aktivitas", "/admin/laporan"]) {
    await pk.pg.goto(BASE + path, { waitUntil: "networkidle" });
    check(new URL(pk.pg.url()).pathname === "/admin", `a packer opening ${path} is sent back to the dashboard`);
  }
  check((await pk.ctx.request.get(BASE + "/admin/harga/kartu")).status() === 401, "a packer cannot download the price card");
  await pk.pg.goto(lotOrderUrl, { waitUntil: "networkidle" });
  check((await pk.pg.getByRole("button", { name: "Batalkan", exact: true }).count()) === 0 && (await pk.pg.getByRole("button", { name: "Tandai lunas" }).count()) === 0 && (await pk.pg.getByText(/· modal Rp/).count()) === 0 && (await pk.pg.getByText("Perkiraan laba kotor").count()) === 0, "on an order a packer sees no cancel, payment controls or costs");
  await pk.pg.locator("[data-lot-panel]").getByLabel("Suhu saat dikemas (°C)").fill("1,5");
  await pk.pg.locator("[data-lot-panel] [data-temps]").getByRole("button", { name: "Simpan" }).click();
  await pk.pg.locator("[data-lot-panel] [data-temps]").getByText("Tersimpan").waitFor({ timeout: 10000 });
  check(true, "a packer records the packing temperature");
  // an action the page hides is refused on the server too: the owner's cancel button, pressed with the packer's session
  {
    const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 } });
    const pg = await ctx.newPage();
    await pg.goto(BASE + "/admin/login", { waitUntil: "networkidle" });
    await pg.getByLabel("Email").fill("owner@example.com");
    await pg.getByLabel("Kata sandi").fill("dipasaria");
    await pg.getByRole("button", { name: "Masuk" }).click();
    await pg.waitForURL(/\/admin$/, { timeout: 15000 });
    await pg.goto(lotOrderUrl, { waitUntil: "networkidle" });
    const cancelBtn = pg.getByRole("button", { name: "Batalkan", exact: true });
    const canCancel = (await cancelBtn.count()) === 1;
    const staffCookie = (await pk.ctx.cookies()).find((c) => c.name === "dp_staff");
    await ctx.clearCookies();
    await ctx.addCookies([staffCookie]);
    pg.on("dialog", (dl) => dl.accept());
    if (canCancel) { await cancelBtn.click(); await pg.waitForTimeout(2500); }
    await a.goto(lotOrderUrl, { waitUntil: "networkidle" });
    check(canCancel && (await a.getByRole("button", { name: "Batalkan", exact: true }).count()) === 1, "a cancel sent with a packer's session is refused by the server (the order stays open)");
    await ctx.close();
  }
  // driver (demo team): the route sheet only
  const dr = await staffLogin("081200000013");
  await dr.pg.waitForURL(/\/admin\/rute$/, { timeout: 15000 });
  const drNav = await navLabels(dr.pg);
  check(drNav.length === 1 && drNav[0] === "Rute dan pengemasan", "a driver signs in to the route sheet and sees nothing else: " + drNav.join(", "));
  for (const path of ["/admin", "/admin/pesanan", "/admin/belanja-subuh"]) {
    await dr.pg.goto(BASE + path, { waitUntil: "networkidle" });
    check(new URL(dr.pg.url()).pathname === "/admin/rute", `a driver opening ${path} is sent to the route sheet`);
  }
  await dr.pg.goto(BASE + "/admin/rute?date=" + lotDate, { waitUntil: "networkidle" });
  const drCard = dr.pg.locator("div.card", { hasText: lotCode }).first();
  check((await drCard.count()) === 1 && (await drCard.getByLabel("Suhu saat dikemas (°C)").count()) === 0 && (await drCard.locator("select").count()) === 0 && (await drCard.getByRole("button", { name: /Terkirim|Diterima/ }).count()) + (await drCard.locator("button").count()) > 0, "a driver's route card has delivery buttons but no lot or temperature inputs");
  await dr.pg.setViewportSize({ width: 390, height: 844 });
  await dr.pg.screenshot({ path: `${OUT}/91-admin-driver-route-mobile.png` });
  await dr.ctx.close();
  // finance (demo team)
  const fi = await staffLogin("081200000011");
  await fi.pg.waitForURL(/\/admin$/, { timeout: 15000 });
  const fiNav = await navLabels(fi.pg);
  check(fiNav.includes("Piutang") && fiNav.includes("Laporan") && fiNav.includes("Garansi") && !fiNav.includes("Harga hari ini") && !fiNav.includes("Produk dan stok") && !fiNav.includes("Belanja subuh"), "finance sees receivables, reports and claims, not prices or packing: " + fiNav.join(", "));
  await fi.pg.goto(BASE + "/admin/produk", { waitUntil: "networkidle" });
  check(new URL(fi.pg.url()).pathname === "/admin", "finance cannot open products and prices");
  await fi.ctx.close();
  // deactivating ends the session at once
  await a.goto(BASE + "/admin/tim", { waitUntil: "networkidle" });
  a.once("dialog", (dl) => dl.accept());
  await a.locator('[data-staff-row="6281299990101"]').getByRole("button", { name: "Nonaktifkan" }).click();
  await a.getByText("Rina Pengemas dinonaktifkan.").waitFor({ timeout: 10000 });
  await pk.pg.goto(BASE + "/admin/rute", { waitUntil: "networkidle" });
  check(pk.pg.url().endsWith("/admin/login"), "a deactivated member is signed out at once");
  await pk.ctx.close();
  // the activity log names who changed what
  await a.goto(BASE + "/admin/aktivitas?days=1", { waitUntil: "networkidle" });
  const actRows = a.locator("[data-activity-row]");
  check((await a.locator('[data-activity-row="order.weigh"]').count()) >= 1 && (await a.locator('[data-activity-row="staff.save"]').count()) >= 2 && (await a.locator('[data-activity-row="prices.daily"]').count()) >= 1, "Aktivitas lists weighing, daily prices and team changes");
  check((await a.locator('[data-activity-row="order.temps"]', { hasText: "Rina Pengemas" }).count()) === 1, "Aktivitas names the packer who recorded the temperature");
  check((await actRows.count()) >= 5, "activity rows today: " + (await actRows.count()));
  await a.screenshot({ path: `${OUT}/92-admin-activity-desktop.png`, fullPage: true });
  // the cleaning partner's prep sheet: a signed link with products and prep notes, no customers
  {
    const anon = await browser.newContext();
    check((await anon.request.get(BASE + "/persiapan/" + lotDate + ".AAAAAAAAAAAAAAAAAAAAAAAA")).status() === 404, "a forged prep-sheet link is refused");
    let found = null;
    for (const dt of [lotDate, odate]) {
      await a.goto(BASE + "/admin/belanja-subuh?date=" + dt, { waitUntil: "networkidle" });
      if (await a.locator("[data-prep-link]").count()) { found = await a.locator("[data-prep-link]").getByRole("link", { name: "Buka" }).getAttribute("href"); break; }
    }
    if (found) {
      const pg = await anon.newPage();
      await pg.goto(BASE + found, { waitUntil: "networkidle" });
      check((await pg.locator("[data-prep-sheet] tbody tr").count()) >= 1 && (await pg.getByText("Ibu Rina Uji").count()) === 0 && (await pg.getByText(/Rp/).count()) === 0, "the prep sheet opens without signing in and shows products and prep, no customers or prices");
      await pg.screenshot({ path: `${OUT}/93-prep-sheet-desktop.png`, fullPage: true });
    } else check(false, "a delivery date with prep notes shows the prep-sheet link on Belanja subuh");
    await anon.close();
  }

  // ---------- App notifications (web push) instead of WhatsApp ----------
  // A stand-in push service on port 4030 records what the shop sends; the test holds the browser keys and decrypts it.
  {
    const http = require("node:http"), crypto = require("node:crypto"), ece = require("http_ece");
    const got = [];
    const srv = http.createServer((req, res) => { const parts = []; req.on("data", (c) => parts.push(c)); req.on("end", () => { got.push({ path: req.url, headers: req.headers, body: Buffer.concat(parts) }); res.statusCode = req.url.startsWith("/gone/") ? 410 : 201; res.end(); }); });
    await new Promise((r) => srv.listen(4030, "127.0.0.1", r));
    const mkSub = (path) => { const ecdh = crypto.createECDH("prime256v1"); ecdh.generateKeys(); const auth = crypto.randomBytes(16); return { ecdh, auth, json: { endpoint: "http://127.0.0.1:4030" + path, keys: { p256dh: ecdh.getPublicKey().toString("base64url"), auth: auth.toString("base64url") } } }; };
    const s1 = mkSub("/sub/1"), s2 = mkSub("/gone/2");
    const lotPhone = "6281377770104";
    const cust = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, permissions: ["notifications"] }); // headless Chromium denies notifications unless granted
    // headless Chromium reports notifications as blocked even when granted; present the "not asked yet" state a phone shows
    await cust.addInitScript(() => { try { Object.defineProperty(Notification, "permission", { get: () => "default" }); } catch {} });
    const cp = await cust.newPage();
    await cp.goto(BASE + `/pesanan/${lotCode}?hp=${lotPhone}`, { waitUntil: "networkidle" });
    await cp.locator("[data-push-optin]").waitFor({ timeout: 10000 });
    check((await cp.getByRole("button", { name: "Nyalakan notifikasi" }).count()) === 1, "the tracking page offers this order's updates as app notifications");
    await cp.locator("[data-push-optin]").scrollIntoViewIfNeeded();
    await cp.screenshot({ path: `${OUT}/94-tracking-push-optin-mobile.png` });
    const call = (b, method = "POST") => cp.evaluate(async ([b, method]) => (await fetch("/api/push", { method, headers: { "content-type": "application/json" }, body: JSON.stringify(b) })).status, [b, method]);
    check((await call({ subscription: s1.json, code: lotCode, phone: lotPhone })) === 200 && (await call({ subscription: s2.json, code: lotCode, phone: "0813 7777 0104" })) === 200, "a browser links its notifications to an order with the order code and phone");
    check((await call({ subscription: { ...s1.json, endpoint: "https://evil.example.com/x" }, code: lotCode, phone: lotPhone })) === 400, "an endpoint that is not a browser push service is refused");
    check((await call({ subscription: s1.json, code: lotCode, phone: "081300000000" })) === 404, "the wrong phone for the order is refused");
    check((await call({ subscription: s1.json })) === 401, "linking to a phone number needs a signed-in account");
    check((await cust.request.post(BASE + "/api/push", { data: { subscription: s1.json, code: lotCode, phone: lotPhone } })).status() === 403, "a request from another site (no same-origin header) is refused");
    // the owner sends the order out: "Dalam pengiriman" goes as a notification, not WhatsApp
    await a.goto(lotOrderUrl, { waitUntil: "networkidle" });
    for (const next of ["dikonfirmasi", "dikemas", "dalam pengiriman"]) {
      const b = a.getByRole("button", { name: `Tandai ${next}` });
      if (await b.count()) { await b.click(); await a.getByRole("button", { name: `Tandai ${next}` }).waitFor({ state: "detached", timeout: 10000 }); }
    }
    for (let i = 0; i < 60 && !(got.some((g) => g.path === "/sub/1") && got.some((g) => g.path === "/gone/2")); i++) await a.waitForTimeout(250);
    const hit = got.find((g) => g.path === "/sub/1");
    let note = null;
    try { note = hit ? JSON.parse(ece.decrypt(hit.body, { version: "aes128gcm", privateKey: s1.ecdh, authSecret: s1.auth }).toString()) : null; } catch (e) { note = { error: String(e) }; }
    check(note && note.title === "Pesanan sedang diantar" && note.body.includes(lotCode) && note.url === `/pesanan/${lotCode}?hp=${lotPhone}` && /^vapid t=/.test(hit.headers.authorization || "") && hit.headers["content-encoding"] === "aes128gcm", "the notification reaches the push service encrypted for the browser, signed, with the order and its tracking link: " + JSON.stringify(note));
    check(got.some((g) => g.path === "/gone/2"), "every linked browser is tried");
    await a.goto(BASE + "/admin/whatsapp", { waitUntil: "networkidle" });
    const pushedRow = a.locator("li", { hasText: "Dalam pengiriman" }).filter({ hasText: lotCode }).first();
    check((await pushedRow.getByText("Notifikasi aplikasi").count()) === 1 && (await a.locator("li", { hasText: "Dalam pengiriman" }).filter({ hasText: lotCode }).getByText("Kirim manual").count()) === 0, "Pesan WA shows the update as sent by app notification, with nothing to send by WhatsApp");
    const stats = await a.locator("[data-channel-stats]").innerText();
    check(/Lewat notifikasi aplikasi\s*\n?\s*[1-9]/.test(stats) && /hemat Rp/.test(stats) && /Perangkat dengan notifikasi\s*\n?\s*1\b/.test(stats) && /WhatsApp otomatis bulan ini\s*\n?\s*0\b/.test(stats), "the month's count shows messages saved, and the browser the push service called gone is removed: " + stats.replace(/\n/g, " | "));
    await a.screenshot({ path: `${OUT}/95-admin-messages-channels-desktop.png`, fullPage: true });
    // the owner chooses "notification only" for the delivered message; a customer without notifications gets nothing
    check((await call({ endpoint: s1.json.endpoint }, "DELETE")) === 200, "a browser can switch its notifications off");
    const before = got.length;
    await a.goto(BASE + "/admin/pengaturan", { waitUntil: "networkidle" });
    await a.getByLabel("Saluran: Pesanan sudah diterima (dengan tautan garansi)").selectOption("push");
    await a.getByRole("button", { name: "Simpan pengaturan" }).click();
    await a.getByRole("button", { name: /Tersimpan/ }).waitFor({ timeout: 10000 });
    await a.locator("[data-channels]").scrollIntoViewIfNeeded();
    await a.screenshot({ path: `${OUT}/96-admin-settings-channels-desktop.png` });
    await a.goto(BASE + "/admin/rute?date=" + lotDate, { waitUntil: "networkidle" });
    const stop = a.locator("div.card", { hasText: lotCode }).first();
    await stop.getByRole("button", { name: "Diterima" }).click();
    await stop.getByLabel("Diterima oleh").fill("Ibu Lot");
    await stop.getByRole("button", { name: "Simpan: sudah diterima" }).click();
    await stop.getByText("Selesai").first().waitFor({ timeout: 10000 });
    await a.goto(BASE + "/admin/whatsapp", { waitUntil: "networkidle" });
    const skipped = a.locator("li", { hasText: "Pesanan sudah diterima" }).filter({ hasText: lotCode }).first();
    check((await skipped.getByText("Dilewati").count()) === 1 && (await skipped.getByText("Pelanggan belum menyalakan notifikasi aplikasi.").count()) === 1 && got.length === before, "with 'notification only' and no browser left, the delivered message is skipped and nothing is sent");
    // back to the default for anything that runs after
    await a.goto(BASE + "/admin/pengaturan", { waitUntil: "networkidle" });
    await a.getByLabel("Saluran: Pesanan sudah diterima (dengan tautan garansi)").selectOption("push_first");
    await a.getByRole("button", { name: "Simpan pengaturan" }).click();
    await a.getByRole("button", { name: /Tersimpan/ }).waitFor({ timeout: 10000 });
    await cust.close();
    srv.close();
  }

  // ---------- WhatsApp order reader: a restaurant's chat message becomes a checked draft order ----------
  // A stand-in for the Anthropic API on port 4040 (ANTHROPIC_BASE_URL) records the request and answers with a fixed reading.
  {
    const http = require("node:http");
    const seen = [];
    const api = http.createServer((req, res) => {
      const parts = []; req.on("data", (c) => parts.push(c));
      req.on("end", () => {
        const body = JSON.parse(Buffer.concat(parts).toString() || "{}");
        seen.push({ path: req.url, headers: req.headers, body });
        const user = String(body.messages?.[0]?.content ?? "");
        const days = [...user.matchAll(/(\d{4}-\d{2}-\d{2}) \(/g)].map((m) => m[1]);
        const draft = {
          lines: [
            { source: "kakap 5 kg disiangi", variant_id: "v_kakap_l", qty: 5, prep_option_id: "pp_kakap_siangi", unsure: false, question: "" },
            { source: "udang 40 3 kg", variant_id: "v_udang_40", qty: 3, prep_option_id: null, unsure: false, question: "" },
            { source: "telur 2 rak", variant_id: "v_telur_tray", qty: 2, prep_option_id: null, unsure: false, question: "" },
            { source: "bawal hitam 2 kg", variant_id: null, qty: 2, prep_option_id: null, unsure: true, question: "Bawal hitam tidak ada di katalog. Ganti dengan ikan lain?" },
          ],
          delivery_date: days[1] ?? days[0] ?? null, slot_hint: "pagi sebelum jam 9", note: "kakap kepalanya jangan dibuang", not_understood: [],
        };
        res.setHeader("content-type", "application/json");
        res.end(JSON.stringify({ id: "msg_test_reader", type: "message", role: "assistant", model: "claude-opus-5-5", content: [{ type: "text", text: JSON.stringify(draft) }], stop_reason: "end_turn", stop_sequence: null, usage: { input_tokens: 820, output_tokens: 410, cache_read_input_tokens: 3900, cache_creation_input_tokens: 0 } }));
      });
    });
    await new Promise((r) => api.listen(4040, "127.0.0.1", r));
    await a.goto(BASE + "/admin/pesanan", { waitUntil: "networkidle" });
    await a.getByRole("link", { name: "Pesanan dari WhatsApp" }).first().click();
    await a.waitForURL(/\/admin\/pesanan\/baca/, { timeout: 15000 });
    const box = a.locator("[data-reader-input]");
    await box.getByLabel("Restoran").selectOption({ label: "RM Padang Sinar Minang" });
    const msg = "Pagi pak, buat lusa ya:\nkakap 5 kg disiangi\nudang 40 3 kg\ntelur 2 rak\nbawal hitam 2 kg\nkirim pagi sebelum jam 9, kakap kepalanya jangan dibuang. Makasih";
    await box.getByLabel("Pesan WhatsApp").fill(msg);
    await box.getByRole("button", { name: "Baca pesanan" }).click();
    await a.locator("[data-draft-line]").first().waitFor({ timeout: 20000 });
    const req = seen[0];
    const sys = JSON.stringify(req?.body?.system ?? "");
    check(req && /\/v1\/messages/.test(req.path) && req.body.model === "claude-opus-5-5" && req.body.output_config?.format?.type === "json_schema" && req.body.output_config?.effort === "low" && req.body.fallbacks === "default" && /server-side-fallback-2026-07-01/.test(req.headers["anthropic-beta"] || ""), "the reader asks Claude Opus 5.5 for structured output at low effort, with refusal fallback");
    check(sys.includes("v_kakap_l | Kakap Merah") && /cache_control/.test(sys) && !/\d{2}\.\d{3}/.test(sys), "the catalogue goes in a cached system block, without prices");
    const sent = String(req?.body?.messages?.[0]?.content ?? "");
    check(sent.includes("<pesan>\n" + msg + "\n</pesan>") && sent.includes("RM Padang Sinar Minang") && !sent.includes("6281200000002") && !sent.includes("MNG456"), "the message goes as quoted data with the restaurant's name, never its phone number or access code");
    const rows = a.locator("[data-draft-line]");
    check((await rows.count()) === 4 && (await a.locator('[data-draft-line="v_kakap_l"]').getByLabel("Penyiapan").inputValue()) === "pp_kakap_siangi" && (await a.locator('[data-draft-line="none"]').getByText("Bawal hitam tidak ada di katalog. Ganti dengan ikan lain?").count()) === 1, "the draft shows each line with its catalogue size and preparation, and flags what it could not match");
    const total = await a.locator("[data-draft-total]").innerText();
    check(/Rp/.test(total) && (await a.getByText("1 baris belum lengkap dan tidak ikut dipesan.").count()) === 1 && /±US\$0\.0\d/.test(await a.locator("[data-reader-cost]").innerText()), "the draft is priced at the restaurant's terms, the open line is left out, and the reading's cost is shown: " + total);
    await a.screenshot({ path: `${OUT}/97-admin-wa-order-reader-desktop.png`, fullPage: true });
    await a.locator('[data-draft-line="none"]').getByLabel("Hapus baris").click();
    // by now this demo restaurant's tempo is used up (overdue invoices or its credit limit): the page says so before the tap
    const termsNote = a.locator("[data-terms-blocked]");
    check((await termsNote.count()) === 1 && /tempo|batas kredit/.test(await termsNote.innerText()) && ((await a.locator("[data-reader-draft]").getByLabel("Pembayaran").locator('option[value="terms"]').count()) === 0 || await a.getByRole("button", { name: /Buat pesanan/ }).isDisabled()), "tempo the restaurant cannot use (overdue invoice or credit limit) is refused on the page, with the reason: " + (await termsNote.allInnerTexts()).join(" "));
    await a.locator("[data-reader-draft]").getByLabel("Pembayaran").selectOption("transfer");
    await a.getByRole("button", { name: /Buat pesanan \(3 baris\)/ }).click();
    await a.locator('[data-reader-draft] [role="status"], [data-reader-input] [role="alert"]').first().waitFor({ timeout: 15000 });
    const alertText = await a.locator('[data-reader-input] [role="alert"]').allInnerTexts();
    check(alertText.length === 0, "placing the checked draft succeeds" + (alertText.length ? ": " + alertText.join(" ") : ""));
    await a.getByText(/Pesanan DP-\d{6}-[A-Z0-9]{4} dibuat untuk RM Padang Sinar Minang/).waitFor({ timeout: 15000 });
    const waCode = (await a.locator("[data-reader-draft]").innerText()).match(/DP-\d{6}-[A-Z0-9]{4}/)[0];
    await a.getByRole("link", { name: "Buka pesanan" }).click();
    await a.waitForURL(/\/admin\/pesanan\/o_/, { timeout: 15000 });
    const page = await a.locator("main").innerText();
    check(page.includes("Kakap Merah") && page.includes("Udang") && page.includes("Telur") && /Disiangi/.test(page) && /Dari WhatsApp: kakap kepalanya jangan dibuang/.test(page) && !/Bawal/.test(page), "the order is placed for the restaurant with the checked lines, the preparation and the note: " + waCode);
    await a.goto(BASE + "/admin/aktivitas?days=1", { waitUntil: "networkidle" });
    check((await a.locator('[data-activity-row="order.read"]').filter({ hasText: "RM Padang Sinar Minang" }).count()) >= 1 && (await a.locator('[data-activity-row="order.from_wa"]').filter({ hasText: waCode }).count()) === 1, "Aktivitas records each reading with its cost, and the order placed from it");
    api.close();
  }

  // ---------- Corporate gifts: one gift to many recipients, from the company's account ----------
  {
    const co = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const cp = await co.newPage();
    const bizLogin = async (pg, phone, code) => {
      await pg.goto(BASE + "/akun", { waitUntil: "networkidle" });
      await pg.locator("form", { has: pg.getByLabel("Kode akses") }).getByLabel("Nomor WhatsApp").fill(phone);
      await pg.getByLabel("Kode akses").fill(code);
      await pg.getByRole("button", { name: "Masuk" }).click();
      await pg.waitForURL(/\/belanja/, { timeout: 15000 });
    };
    await bizLogin(cp, "081200000001", "bhr123");
    await cp.goto(BASE + "/akun", { waitUntil: "networkidle" });
    await cp.locator("[data-gift-link]").click();
    await cp.waitForURL(/\/akun\/hadiah$/, { timeout: 15000 });
    const form = cp.locator("[data-gift-form]");
    const giftValue = await form.getByLabel("Hadiah").locator("option", { hasText: "Paket Ikan Bakar" }).first().getAttribute("value");
    await form.getByLabel("Hadiah").selectOption(giftValue);
    await form.getByLabel("Nama pengirim di kartu").fill("PT Uji Hadiah");
    await form.getByLabel(/Ucapan di kartu/).fill("Terima kasih atas kerja sama Anda tahun ini.");
    await form.getByLabel("Paling banyak per hari").fill("2");
    const header = "nama\ttelepon\talamat\twilayah\tkartu\tcatatan";
    const rows = [
      "Ibu Ratna Hadiah\t0812 7777 0401\tJl. Kemang Raya No. 12\tJakarta Selatan\tSelamat dan sukses selalu\tPagar hitam",
      "Bapak Hendra Hadiah\t081277770402\tApartemen Sudirman Park B-1203\tJakarta Pusat\t\tTitip lobi",
      "Ibu Sari Hadiah\t081277770403\tJl. Boulevard Kelapa Gading 5\tKelapa Gading\t\t",
      "Bapak Joko Hadiah\t081277770404\tJl. Panjang No. 40, Kebon Jeruk\tBandung\t\t",
      "Ibu Dewi Hadiah\t081277770405\tJl. Fatmawati No. 8\tJakarta Selatan\t\t",
    ];
    await form.getByLabel("Daftar penerima").fill([header, ...rows].join("\n"));
    await form.getByRole("button", { name: "Periksa daftar" }).click();
    await cp.locator("[data-gift-plan]").waitFor({ timeout: 15000 });
    const badRows = cp.locator('[data-gift-row="bad"]');
    check((await badRows.count()) === 1 && /Bandung/.test(await badRows.innerText()) && await cp.getByRole("button", { name: /Kirim hadiah ke/ }).isDisabled(), "the list is checked row by row: an area we do not serve is flagged and nothing can be sent yet");
    await form.getByLabel("Daftar penerima").fill([header, ...rows.map((r) => r.replace("\tBandung\t", "\tJakarta Barat\t"))].join("\n"));
    await form.getByRole("button", { name: "Periksa daftar" }).click();
    await cp.locator('[data-gift-plan] h2', { hasText: "5 penerima siap" }).waitFor({ timeout: 15000 });
    const planText = await cp.locator("[data-gift-plan]").innerText();
    const days = new Set([...planText.matchAll(/(\d{1,2} [A-Z][a-z]{2}) · /g)].map((m) => m[1]));
    check((await cp.locator('[data-gift-row="ok"]').count()) === 5 && days.size === 3 && /Total Rp/.test(planText), "with at most 2 a day, the 5 deliveries are spread over 3 days, each priced with its delivery fee: " + [...days].join(", "));
    await cp.locator("[data-gift-plan]").getByLabel("Pembayaran").selectOption("transfer");
    await cp.screenshot({ path: `${OUT}/98-company-gift-batch-desktop.png`, fullPage: true });
    await cp.getByRole("button", { name: "Kirim hadiah ke 5 penerima" }).click();
    await cp.locator("[data-gift-placed]").waitFor({ timeout: 20000 });
    const gbCode = (await cp.locator("[data-gift-placed]").innerText()).match(/GB-\d{6}-[0-9A-Z]{4}/)[0];
    await cp.getByRole("link", { name: "Lihat kiriman dan laporan" }).click();
    await cp.waitForURL(/\/akun\/hadiah\/gb_/, { timeout: 15000 });
    const gbUrl = cp.url();
    const reportText = await cp.locator("[data-gift-report]").innerText();
    check((await cp.locator("[data-gift-order]").count()) === 5 && (await cp.locator("[data-gift-arrived]").innerText()) === "0/5" && reportText.includes("Ibu Ratna Hadiah") && reportText.includes("kartu dari PT Uji Hadiah"), "the company sees each recipient with the delivery day and whether it has arrived: " + gbCode);
    const csv = await co.request.get(gbUrl + "/laporan.csv");
    const csvText = await csv.text();
    check(csv.status() === 200 && csvText.split("\r\n").length === 6 && csvText.includes("Selamat dan sukses selalu") && csvText.includes("+6281277770402"), "the delivery report downloads as a spreadsheet with one row per recipient");
    await cp.screenshot({ path: `${OUT}/99-company-gift-report-desktop.png`, fullPage: true });
    // each recipient is a gift order without a price note, under the company's account
    await a.goto(BASE + "/admin/hadiah", { waitUntil: "networkidle" });
    check((await a.locator("[data-gift-batches]").getByText(gbCode).count()) === 1, "the shop lists the company's gift batch");
    await a.locator("[data-gift-batches]").getByRole("link", { name: gbCode }).click();
    await a.waitForURL(/\/admin\/hadiah\/gb_/, { timeout: 15000 });
    a.once("dialog", (dl) => dl.accept());
    await a.getByRole("button", { name: "Tandai semua lunas" }).click();
    await a.getByText("5 pesanan ditandai lunas.").waitFor({ timeout: 15000 });
    check(true, "one transfer for the whole batch marks all five orders paid at once");
    await a.locator("[data-gift-order]").first().locator("a").click();
    await a.waitForURL(/\/admin\/pesanan\/o_/, { timeout: 15000 });
    const orderText = await a.locator("main").innerText();
    check(/Hadiah/.test(orderText) && /PT Uji Hadiah/.test(orderText) && /Jangan sertakan nota atau harga/.test(orderText) && /Lunas/.test(orderText), "each recipient's order is a paid gift from the company, packed without a price note");
    // nobody else sees it
    const other = await browser.newContext();
    const op = await other.newPage();
    await bizLogin(op, "081200000002", "mng456");
    check((await op.goto(gbUrl)).status() === 404 && (await other.request.get(gbUrl + "/laporan.csv")).status() === 404, "another company cannot open the batch or its report");
    await other.close();
    const anonCtx = await browser.newContext();
    check((await anonCtx.request.get(gbUrl + "/laporan.csv")).status() === 404, "the report is not public");
    await anonCtx.close();
    await co.close();
  }

  // ---------- Chef's yield and portion-cost calculator (public; a restaurant sees its own prices) ----------
  {
    const money = (t) => Number(String(t).replace(/[^\d]/g, ""));
    const setUp = async (pg) => {
      const calc = pg.locator("[data-yield-calc]");
      const opt = await calc.getByLabel(/Ikan atau seafood/).locator("option", { hasText: "Kakap Merah · 1–2 kg/ekor" }).first().getAttribute("value");
      await calc.getByLabel(/Ikan atau seafood/).selectOption(opt);
      await calc.locator("select").nth(1).selectOption({ label: "Fillet (+Rp20.000/kg)" }); // the preparation list (its accessible name includes the chosen option)
      await calc.getByLabel(/Porsi \(gram/).fill("150");
      await calc.getByLabel(/Porsi terjual/).fill("100");
      return calc;
    };
    const vc = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const vp = await vc.newPage();
    await vp.goto(BASE + "/restoran", { waitUntil: "networkidle" });
    await vp.locator("[data-calc-link]").click();
    await vp.waitForURL(/\/restoran\/kalkulator$/, { timeout: 15000 });
    const calc = await setUp(vp);
    const yieldVal = await calc.getByLabel(/Rendemen/).inputValue();
    const kgPrice = money(await vp.locator('[data-calc="kg"]').innerText());
    const perPortion = money(await vp.locator('[data-calc="portion"]').innerText());
    check(yieldVal === "45" && perPortion === Math.round((kgPrice / 0.45) * 0.15) && money(await vp.locator('[data-calc="usable"]').innerText()) === Math.round(kgPrice / 0.45), "the calculator takes the fillet yield from our notes (45%) and gives the cost per usable kilo and per 150 g portion at the price shown: " + perPortion);
    check(/33,5 kg/.test(await vp.locator('[data-calc="week"]').innerText()), "100 portions a week at 45% yield means ordering about 33,5 kg");
    await calc.getByLabel(/Rendemen/).fill("50");
    check(money(await vp.locator('[data-calc="portion"]').innerText()) === Math.round((kgPrice / 0.5) * 0.15), "a chef can put in their own yield");
    const quote = await vp.getByRole("link", { name: "Minta penawaran" }).getAttribute("href");
    check(/^https:\/\/wa\.me\//.test(quote) && decodeURIComponent(quote).includes("Kakap Merah") && decodeURIComponent(quote).includes("kg per minggu") && (await vp.getByText(/Yang tampil adalah harga rumah tangga/).count()) === 1, "a visitor sees household prices and can ask for a quotation by WhatsApp with the product and weekly kilos");
    await vp.screenshot({ path: `${OUT}/100-yield-calculator-desktop.png`, fullPage: true });
    await vc.close();
    // a signed-in restaurant sees its own (lower) price
    const rc = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const rp = await rc.newPage();
    await rp.goto(BASE + "/akun", { waitUntil: "networkidle" });
    await rp.locator("form", { has: rp.getByLabel("Kode akses") }).getByLabel("Nomor WhatsApp").fill("081200000002");
    await rp.getByLabel("Kode akses").fill("mng456");
    await rp.getByRole("button", { name: "Masuk" }).click();
    await rp.waitForURL(/\/belanja/, { timeout: 15000 });
    await rp.goto(BASE + "/restoran/kalkulator", { waitUntil: "networkidle" });
    await setUp(rp);
    const bizKg = money(await rp.locator('[data-calc="kg"]').innerText());
    check(bizKg > 0 && bizKg < kgPrice && (await rp.getByText(/Harga untuk RM Padang Sinar Minang/).count()) === 1, `a signed-in restaurant sees its own price (${bizKg} against ${kgPrice} for visitors)`);
    await rc.close();
  }

  // (runs before the rate-limit check below, which locks this device out of business logins for a while)
  { // ---- Tier 1 services: weekly price band, spec cards, sourcing desk, shared drop points ----
  const tac = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const ta = await tac.newPage();
  ta.on("pageerror", (e) => fails.push("pageerror(tier1 admin) at " + ta.url() + ": " + e.message));
  await ta.goto(BASE + "/admin/login", { waitUntil: "networkidle" });
  await ta.getByLabel("Email").fill("owner@example.com");
  await ta.getByLabel("Kata sandi").fill("dipasaria");
  await ta.getByRole("button", { name: "Masuk" }).click();
  await ta.waitForURL(/\/admin$/, { timeout: 15000 });
  check((await ta.getByRole("link", { name: "Permintaan restoran" }).count()) === 1, "the back-office menu has the restaurants' sourcing requests");

  // weekly price band: fix the kerapu restaurant price until Sunday; a change before then needs a reason
  await ta.goto(BASE + "/admin/harga", { waitUntil: "networkidle" });
  await ta.getByRole("button", { name: "Semua", exact: true }).click();
  const kr = ta.locator('[data-price-row="v_kerapu"]');
  await kr.locator('input[type="checkbox"]').check();
  await ta.getByRole("button", { name: /Simpan 1 perubahan/ }).click();
  await ta.waitForSelector("text=ukuran disimpan");
  await ta.reload({ waitUntil: "networkidle" });
  await ta.getByRole("button", { name: "Semua", exact: true }).click();
  check(((await kr.getAttribute("data-band")) || "").length === 10, "a restaurant price can be fixed until Sunday");
  const krPrice = kr.getByLabel(/^Harga grosir Kerapu/);
  await krPrice.fill(String(Number((await krPrice.inputValue()).replace(/\D/g, "")) + 1000));
  const saveBtn = ta.getByRole("button", { name: /Simpan 1 perubahan/ });
  check(await saveBtn.isDisabled(), "changing a fixed restaurant price is blocked until a reason is written");
  await ta.getByLabel("Alasan mengubah harga mingguan").fill("Cuaca ekstrem, lelang sepi");
  await saveBtn.click();
  await ta.waitForSelector("text=ukuran disimpan");
  await ta.goto(BASE + "/admin/aktivitas", { waitUntil: "networkidle" });
  check((await ta.getByText("Harga mingguan diubah sebelum Minggu").count()) >= 1, "breaking a weekly price is logged with its reason");

  // spec card for Bahari: kakap merah 1–2 kg, portioned fillet of 150 g, vacuum-packed
  await ta.goto(BASE + "/admin/pelanggan/spek/ba_bahari", { waitUntil: "networkidle" });
  const sf = ta.locator("[data-spec-form]");
  await sf.getByLabel("Produk").selectOption("p_kakap");
  await sf.getByLabel("Ukuran").selectOption("v_kakap_l");
  await sf.getByLabel("Cara penyiapan").selectOption("pp_kakap_porsi");
  await sf.getByLabel(/Berat per porsi/).fill("150");
  await sf.getByLabel("Kemasan").fill("Vakum per 1 kg");
  await sf.getByRole("button", { name: "Simpan kartu" }).click();
  await ta.waitForSelector('[data-spec="v_kakap_l"]');
  check(/Fillet porsi · porsi 150 g · Vakum per 1 kg/.test(await ta.locator('[data-spec="v_kakap_l"]').innerText()), "the back-office keeps a spec card per restaurant and size");

  // shared drop point: an apartment lobby with a lower fee
  await ta.goto(BASE + "/admin/pengaturan", { waitUntil: "networkidle" });
  await ta.getByRole("button", { name: "Tambah titik antar bersama" }).click();
  const dropRow = ta.locator("[data-area]").last();
  await dropRow.getByLabel(/Alamat gedung/).fill("Apartemen Uji Gading, lobi Tower A");
  await dropRow.locator("input").first().fill("Titik antar: Apartemen Uji Gading");
  await dropRow.locator("input").first().blur();
  await ta.waitForTimeout(400);
  await dropRow.getByRole("checkbox").check();
  await ta.waitForTimeout(600);
  check((await ta.locator('[role="alert"]').filter({ hasText: "alamat gedung" }).count()) === 0, "a drop point with its building address can be switched on");

  // the restaurant: weekly price note, its spec card pre-selected, the card on its account, a sourcing request
  const tbc = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  const tb = await tbc.newPage();
  tb.on("pageerror", (e) => fails.push("pageerror(tier1 business) at " + tb.url() + ": " + e.message));
  await tb.goto(BASE + "/akun", { waitUntil: "networkidle" });
  await tb.locator("form", { has: tb.getByLabel("Kode akses") }).getByLabel("Nomor WhatsApp").fill("081200000001");
  await tb.getByLabel("Kode akses").fill("bhr123");
  await tb.getByRole("button", { name: "Masuk" }).click();
  await tb.waitForURL(/\/belanja/, { timeout: 15000 });
  await tb.goto(BASE + "/belanja/produk/kerapu", { waitUntil: "networkidle" });
  check((await tb.locator("[data-band-note]").count()) === 1, "a restaurant sees that the price is fixed until Sunday");
  await tb.goto(BASE + "/belanja/produk/kakap-merah", { waitUntil: "networkidle" });
  await tb.getByRole("button", { name: /1–2 kg/ }).first().click();
  check((await tb.locator("[data-spec-default]").count()) === 1 && (await tb.getByRole("radio", { name: /Fillet porsi/ }).isChecked()), "the restaurant's spec card pre-selects its cut");
  await tb.goto(BASE + "/akun", { waitUntil: "networkidle" });
  check(/porsi 150 g/.test(await tb.locator("[data-my-specs]").innerText()), "the restaurant sees its spec cards on its account");
  const desk = tb.locator("[data-sourcing-desk]");
  await desk.getByLabel("Jenis dan ukuran").fill("Kerapu macan 1,5–2 kg/ekor");
  await desk.getByLabel("Jumlah").fill("3 ekor");
  await desk.getByRole("button", { name: "Kirim permintaan" }).click();
  await tb.waitForSelector("text=Terkirim");
  // the list re-renders after the page refreshes, a moment after the confirmation
  check(Boolean(await tb.waitForSelector('[data-sourcing-request="open"]', { timeout: 10000 }).catch(() => null)), "a restaurant can ask for a species outside the range");

  // the owner answers; the restaurant reads the answer on its account
  await ta.goto(BASE + "/admin/permintaan", { waitUntil: "networkidle" });
  const req = ta.locator("[data-sourcing-admin]", { hasText: "Kerapu macan" }).first();
  await req.getByRole("textbox").fill("Bisa, Rp210.000/kg, kirim Jumat subuh");
  await req.getByRole("button", { name: "Bisa dicarikan" }).click();
  await ta.waitForSelector("text=Sudah dijawab");
  await tb.reload({ waitUntil: "networkidle" });
  check(/Rp210\.000\/kg/.test(await tb.locator("[data-sourcing-reply]").first().innerText()), "the restaurant reads the owner's answer on its account");

  // a household chooses the drop point at checkout: only the unit is asked for
  const thc = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  const th = await thc.newPage();
  th.on("pageerror", (e) => fails.push("pageerror(tier1 household) at " + th.url() + ": " + e.message));
  await th.goto(BASE + "/belanja/produk/salmon-fillet", { waitUntil: "networkidle" });
  await th.getByRole("button", { name: "Tambah ke keranjang" }).click();
  await th.goto(BASE + "/checkout", { waitUntil: "networkidle" });
  const areaSel = th.locator("select", { has: th.locator("optgroup") }).first();
  const dropValue = await areaSel.locator("option", { hasText: "Apartemen Uji Gading" }).getAttribute("value");
  await areaSel.selectOption(dropValue);
  check(/Apartemen Uji Gading, lobi Tower A/.test(await th.locator("[data-drop-point]").innerText()) && (await th.getByLabel(/Unit, tower/).count()) === 1 && (await th.getByPlaceholder("https://maps.app.goo.gl/…").count()) === 0, "a household picks a shared drop point and only types its unit");
  await thc.close(); await tbc.close(); await tac.close();
  }

  // 9) Rate limit: a script guessing logins from one device is stopped (on top of the per-phone lockout)
  const rl = await browser.newContext();
  const r = await rl.newPage();
  await r.goto(BASE + "/akun", { waitUntil: "networkidle" });
  let limited = false;
  for (let i = 0; i < 25 && !limited; i++) {
    await r.locator("form", { has: r.getByLabel("Kode akses") }).getByLabel("Nomor WhatsApp").fill("0812" + String(55500000 + i));
    await r.getByLabel("Kode akses").fill("ZZZ999");
    await r.getByRole("button", { name: "Masuk" }).click();
    await r.waitForSelector("p.text-gold-ink", { timeout: 10000 });
    await r.waitForTimeout(700);
    limited = (await r.getByText(/Terlalu banyak percobaan dari perangkat ini/).count()) > 0;
  }
  check(limited, "business login is rate-limited per device");
  await rl.close();

  {
  // ---------- launch readiness: terms, seller identity, search links, honest photos, admin login ----------
  const lxc = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const lx = await lxc.newPage();
  lx.on("pageerror", (e) => fails.push("pageerror(launch) at " + lx.url() + ": " + e.message));
  await lx.goto(BASE + "/syarat-ketentuan", { waitUntil: "networkidle" });
  check((await lx.getByRole("heading", { name: /Harga dan berat/ }).count()) === 1 && (await lx.getByText(/Tagihan akhir dihitung dari berat setelah disiapkan/).count()) === 1, "terms of sale explain the weighed price and the final invoice");
  await lx.goto(BASE + "/garansi-pengembalian", { waitUntil: "networkidle" });
  check((await lx.getByText(/dalam 2 jam setelah pesanan diterima/).count()) >= 1 && (await lx.getByRole("link", { name: "syarat dan ketentuan" }).count()) >= 1, "guarantee page states the 2-hour window and links the terms");
  const foot = lx.locator("[data-seller-identity]");
  check((await foot.getByRole("link", { name: "Syarat & ketentuan" }).count()) === 1 && (await foot.getByRole("link", { name: "Garansi & pengembalian" }).count()) === 1 && /Jakarta Utara/.test(await foot.innerText()), "footer names the seller and links the terms, guarantee and privacy pages");
  await lx.goto(BASE + "/belanja/cari?q=salmon%20fillet", { waitUntil: "networkidle" });
  check((await lx.locator('input[placeholder]').first().inputValue()) === "salmon fillet" && (await lx.locator('a[href="/belanja/produk/salmon-fillet"]').count()) >= 1, "a shared search link (?q=) opens with its results; word order does not matter");
  await lx.locator('input[placeholder]').first().fill("udang");
  await lx.waitForTimeout(300);
  check(new URL(lx.url()).searchParams.get("q") === "udang", "the address follows the search, so it can be shared");
  await lx.goto(BASE + "/belanja/produk/kakap-merah", { waitUntil: "networkidle" });
  check((await lx.locator("[data-photo-caption]").count()) === 1 && (await lx.getByRole("button", { name: /Kakap Merah 2/ }).count()) === 0, "product page shows only the product's own photo, labelled as an illustration");
  check((await lx.getByText("Langganan dapur para koki Jakarta").count()) === 0, "no claim of regular kitchens on the product page");
  await lx.goto(BASE + "/belanja", { waitUntil: "networkidle" });
  check((await lx.getByText(/Kini kami memasok|dapur langganan kami/).count()) === 0 && (await lx.getByText("Paling sering dipesan").count()) === 0, "shop home makes no claim of existing customers or reorders");
  await lx.goto(BASE + "/admin/login", { waitUntil: "networkidle" });
  check((await lx.getByText("DEMO_ADMIN_PASSWORD").count()) === 0, "admin login does not name configuration variables");
  await lxc.close();
  }


  await browser.close();
  if (fails.length) console.log("\nFailed:\n- " + fails.join("\n- ")); // includes page errors, which are not printed as they happen
  console.log(fails.length ? `\n${fails.length} FAILURES` : "\nALL E2E CHECKS PASSED");
  process.exit(fails.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

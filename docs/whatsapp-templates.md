# WhatsApp message templates

Create these in **WhatsApp Manager**, under Account tools and then Message templates. For each one:
- choose **Create template**;
- set the category to **Utility**;
- set the language to **Indonesian (id)**;
- copy the **name** and **body** exactly as below.

Meta asks for a sample value for every variable: use the samples given. Approval usually takes minutes to a day.

Until a template is approved, its messages fail with error 132001. They then appear in Back-office → Pesan WA, where they can be sent by hand or with **Kirim ulang** once approved.

The app fills the variables from the order (`src/lib/notify/templates.ts`). If you change wording here, change it there too.

| Template name | Sent when | Variables |
|---|---|---|
| `dipasaria_pesanan_diterima` | An order is placed (checkout) | 5 |
| `dipasaria_tagihan_akhir` | An order with weighed items is weighed (corrected amounts are sent again) | 5 |
| `dipasaria_pembayaran_diterima` | Payment is confirmed (QRIS gateway, "Tandai lunas", or COD cash recorded at delivery) | 4 |
| `dipasaria_dalam_pengiriman` | The order is marked "Dalam pengiriman" | 4 |
| `dipasaria_pengingat_bayar` | 30 minutes before an unpaid order's payment deadline | 5 |
| `dipasaria_pesanan_dibatalkan` | An order is cancelled (by you, or automatically when unpaid) | 4 |
| `dipasaria_pesanan_sampai` | Delivery mode records the order as received; asks for a rating and carries the 2-hour guarantee link | 3 |
| `dipasaria_keputusan_garansi` | You decide a freshness-guarantee report (replace, refund or decline) | 3 |
| `dipasaria_stok_tersedia` | A sold-out product is switched back on, for customers who tapped "Kabari saya" | 2 |
| `dipasaria_pesanan_rutin` | A restaurant's standing order, or a household's weekly box, is placed (with any items left out; for a box also the total and the payment deadline) | 5 |
| `dipasaria_ringkasan_tagihan` | You send a restaurant its tempo summary from Back-office → Piutang (on request, not automatic) | 7 |

## Pesanan diterima: `dipasaria_pesanan_diterima`

Body:

```
Halo {{1}}, pesanan Dipasaria {{2}} sudah kami terima untuk pengiriman {{3}}. Total {{4}}.

Lihat status dan cara bayar: {{5}}

Terima kasih.
```

Samples:

- `{{1}}`: Ibu Rina
- `{{2}}`: DP-261116-AB2C
- `{{3}}`: Senin, 16 November 2026, Siang 10.00–13.00
- `{{4}}`: Rp233.000
- `{{5}}`: https://dipasaria.com/pesanan/DP-261116-AB2C?hp=6281300000001

## Tagihan akhir setelah ditimbang: `dipasaria_tagihan_akhir`

Body:

```
Halo {{1}}, pesanan {{2}} sudah ditimbang. Tagihan akhir {{3}}. {{4}}

Rincian dan foto timbangan setiap produk: {{5}}

Terima kasih.
```

Samples:

- `{{1}}`: Ibu Rina
- `{{2}}`: DP-261116-AB2C
- `{{3}}`: Rp248.500
- `{{4}}`: Silakan bayar dengan QRIS lewat tautan di bawah. Pembayaran terkonfirmasi otomatis.
- `{{5}}`: https://dipasaria.com/pesanan/DP-261116-AB2C?hp=6281300000001

## Pembayaran diterima: `dipasaria_pembayaran_diterima`

Body:

```
Terima kasih, {{1}}. Pembayaran {{2}} untuk pesanan {{3}} sudah kami terima. Pesanan Anda kami kirim {{4}}.

Salam segar, Dipasaria.
```

Samples:

- `{{1}}`: Ibu Rina
- `{{2}}`: Rp248.500
- `{{3}}`: DP-261116-AB2C
- `{{4}}`: Senin, 16 November 2026, Siang 10.00–13.00

## Dalam pengiriman: `dipasaria_dalam_pengiriman`

Body:

```
Halo {{1}}, pesanan {{2}} sedang diantar ke alamat Anda. Jam pengiriman: {{3}}.

Lacak pesanan: {{4}}

Terima kasih.
```

Samples:

- `{{1}}`: Ibu Rina
- `{{2}}`: DP-261116-AB2C
- `{{3}}`: Siang 10.00–13.00
- `{{4}}`: https://dipasaria.com/pesanan/DP-261116-AB2C?hp=6281300000001

## Pengingat pembayaran: `dipasaria_pengingat_bayar`

Body:

```
Halo {{1}}, pesanan {{2}} sebesar {{3}} belum dibayar. Mohon bayar sebelum {{4}} WIB agar pesanan tidak dibatalkan otomatis.

Bayar di sini: {{5}}

Terima kasih.
```

Samples:

- `{{1}}`: Ibu Rina
- `{{2}}`: DP-261116-AB2C
- `{{3}}`: Rp233.000
- `{{4}}`: 15 Nov 21.50
- `{{5}}`: https://dipasaria.com/pesanan/DP-261116-AB2C?hp=6281300000001

## Pesanan dibatalkan: `dipasaria_pesanan_dibatalkan`

Body:

```
Halo {{1}}, pesanan {{2}} dibatalkan karena {{3}}. Bila Anda sudah membayar, dana Anda akan kami kembalikan.

Pesan lagi: {{4}}

Terima kasih.
```

Samples:

- `{{1}}`: Ibu Rina
- `{{2}}`: DP-261116-AB2C
- `{{3}}`: pembayaran belum kami terima sampai batas waktu
- `{{4}}`: https://dipasaria.com/belanja

## Pesanan sudah diterima: `dipasaria_pesanan_sampai`

Body:

```
Halo {{1}}, pesanan {{2}} sudah diterima. Terima kasih!

Beri nilai pesanan Anda lewat tautan di bawah. Ada produk yang kurang segar atau tidak sesuai? Laporkan dengan foto dalam 2 jam lewat tautan yang sama. Kami akan mengganti produknya atau mengembalikan dana Anda.

Tautan pesanan: {{3}}

Salam segar, Dipasaria.
```

Samples:

- `{{1}}`: Ibu Rina
- `{{2}}`: DP-261116-AB2C
- `{{3}}`: https://dipasaria.com/pesanan/DP-261116-AB2C?hp=6281300000001

## Keputusan laporan garansi: `dipasaria_keputusan_garansi`

Body:

```
Halo {{1}}, laporan garansi Anda untuk pesanan {{2}} sudah kami proses: {{3}}

Terima kasih sudah memberi tahu kami.
```

Samples:

- `{{1}}`: Ibu Rina
- `{{2}}`: DP-261116-AB2C
- `{{3}}`: dana Anda kami kembalikan (Rp95.000). Maaf, kakap kurang segar.

## Produk tersedia lagi: `dipasaria_stok_tersedia`

Body:

```
Kabar baik: {{1}} sudah tersedia lagi untuk pengiriman berikutnya.

Pesan di sini: {{2}}

Anda menerima pesan ini karena meminta dikabari di situs Dipasaria.
```

Samples:

- `{{1}}`: Kakap Merah
- `{{2}}`: https://dipasaria.com/belanja/produk/kakap-merah

Meta may classify back-in-stock messages as **Marketing**: they are sent only to customers who asked for them, but if Meta re-categorises the template, the price per message is the marketing rate.

## Pesanan rutin dibuat: `dipasaria_pesanan_rutin`

Body:

```
Halo {{1}}, pesanan terjadwal Anda untuk pengiriman {{2}} sudah kami buat dengan nomor {{3}}. {{4}}

Rincian: {{5}}

Terima kasih.
```

Samples:

- `{{1}}`: Seafood Bahari Gading
- `{{2}}`: Senin, 16 November 2026, Dapur 05.00–08.00
- `{{3}}`: DP-261116-BHR1
- `{{4}}`: Tidak tersedia malam ini: Telur Ayam Negeri habis hari ini. Produk lainnya tetap dikirim.
- `{{5}}`: https://dipasaria.com/pesanan/DP-261116-BHR1?hp=6281200000001

The same template announces a household's weekly box. No new approval is needed: only variable `{{4}}` differs, for example `Semua produk tersedia. Total Rp244.000. Mohon bayar sebelum 25 Nov, 20.00 WIB, atau lewati minggu ini melalui tautan di bawah.`

## Ringkasan tagihan tempo: `dipasaria_ringkasan_tagihan`

Body:

```
Halo {{1}}, berikut ringkasan tagihan tempo {{2}} per {{3}}. Sisa tagihan {{4}}, termasuk {{5}} yang sudah lewat jatuh tempo.

Rincian tagihan dan rekening koran: {{6}}

Bayar ke rekening {{7}}. Terima kasih.
```

Samples:

- `{{1}}`: Pak Hendra
- `{{2}}`: Seafood Bahari Gading
- `{{3}}`: Senin, 23 November 2026
- `{{4}}`: Rp3.031.000
- `{{5}}`: Rp0
- `{{6}}`: https://dipasaria.com/tagihan/ba_bahari.20825.fFPc7ic79MNRxA5aPUUA34HivyNhTGTV
- `{{7}}`: BCA 1234567890 a.n. PT Dipasaria

The link is signed and works for 45 days without signing in; it shows only that restaurant's statement and invoices.
## Login code: `dipasaria_kode_masuk` (category **Authentication**)

This one is different: in WhatsApp Manager choose category **Authentication**, language Indonesian, name `dipasaria_kode_masuk`, and code delivery **Copy code**. Meta writes the text itself ("*{{1}}* adalah kode verifikasi Anda."). Optionally tick "Add security recommendation" and set the expiry to 10 minutes, matching the app.

The app sends the 6-digit code in the body and in the copy-code button. Customers use it to sign in to their household account (`/akun`). Authentication messages are billed at Meta's authentication rate.

If Meta's API rejects the button format, set `WHATSAPP_OTP_BUTTON_SUBTYPE` to the value Meta's error asks for. The failure appears on Back-office → Sistem.

## Notes

- Body text may contain line breaks, but variable values may not. The app removes them automatically.
- Keep the category **Utility**. Promotional wording may make Meta reclassify a template as Marketing, which costs more and needs separate consent.
- Customers can untick WhatsApp updates at checkout. Each message type can be switched off in Back-office → Pengaturan.

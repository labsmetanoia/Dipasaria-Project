# Tier 1 services: how to use them

**Date:** 6 December 2026. **Basis:** the strategy assessment of 6 December 2026, Tier 1 ("do now").

The assessment's Tier 1 asks the platform to charge for expertise Dipasaria already has. This page lists what each item is, where it lives, and what the owner does with it. Before any of it works on the live site, run `supabase/migrations/025_tier1_services.sql`, then `schema.sql` and `seed.sql`, in the Supabase SQL editor.

| Tier 1 item | Where | What it does |
| --- | --- | --- |
| Cut-to-spec preparation and portioning | Product preparation options; spec cards | New option **Fillet porsi** (Rp 25,000/kg of whole fish) on kakap merah, kakap putih and kerapu. The portion weight comes from the restaurant's spec card or the order note |
| Standing orders with weekly price bands | Harga hari ini | A restaurant price can be fixed until Sunday. Restaurants see "Harga tetap s/d …" on the product page |
| Spec card per account | Pelanggan → a restaurant → Kartu spesifikasi | Per size: cut, grams per portion, packing and a note. Shown on the order page, the packing sheet (Rute), the cleaning partner's sheet and the restaurant's account. The cut is pre-selected when the restaurant orders |
| One drop: fish, chicken, eggs, basics | Already built | One order and one delivery for every category. Nothing new was needed |
| Seasonal pre-orders, gifts, corporate packages | Pre-order musiman | New **Ikan Imlek** campaign (large milkfish and whole grouper, fixed price per fish, delivered 4–5 February 2027), switched off. The Lebaran gift box was already there, also switched off |
| Chef's sourcing desk | Restaurant: Akun → Minta dicarikan. Owner: Permintaan restoran | A restaurant asks for a species or size outside the range; the owner gets an alert and answers with an offer or a no. The answer shows on the restaurant's account, and a button sends it by WhatsApp. Unanswered requests appear in the morning brief |
| Apartment and office group drops | Pengaturan → Wilayah pengiriman → Tambah titik antar bersama | A drop point is one building with its own lower fee. Households choose it at checkout and type only their unit; the order goes to the building's address plus the unit |

## Weekly price bands, step by step

1. On Monday morning, open **Harga hari ini** and choose **Semua**.
2. Click **Harga grosir mingguan s/d Minggu …**. For every size without a band, it fills in the weekly suggestion and ticks **tetap s/d** on that row. The weekly suggestion is the 7-day average cost at the wholesale target margin plus the buffer set in Pengaturan (default 2 points). Adjust any price, untick sizes you do not want to fix, then save.
3. During the week, a fixed restaurant price can still change, for example after extreme weather or an empty auction. But saving asks for a reason, and the change is listed in **Aktivitas** as "Harga mingguan diubah sebelum Minggu". Household prices always follow the day.
4. A restaurant's contract price, when it has one, still comes before the weekly price.

## Spec cards, step by step

1. Agree the spec with the chef: species and size, cut, grams per portion, packing.
2. Go to **Pelanggan**, open the restaurant, and click **Kartu spesifikasi**. Fill in one card per size. Saving a card for a size that already has one replaces it.
3. From then on, the card appears in three places:
   - under that line on every order from the restaurant;
   - on the packing sheet;
   - on the cleaning partner's sheet.

   The restaurant sees its cards on its account page.

## Drop points, step by step

1. Find a building on the route with several customers: an apartment tower or an office.
2. In **Pengaturan**, click **Tambah titik antar bersama**, then:
   - name it ("Titik antar: Apartemen …");
   - set a fee lower than the area's;
   - fill in the building's address and where orders are handed over (lobby, security desk);
   - switch it on.
3. Tell the building's residents (WhatsApp group, flyer at the lobby). Their orders arrive together on one run, so delivery costs less per order. They appear on the route sheet under the drop point's name.

Drop points are offered to households only; restaurants keep their kitchen address. If you run `pilot-scope.sql` again after creating drop points, it switches them off with the other areas, so add them after it.

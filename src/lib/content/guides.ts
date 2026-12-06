// Bilingual kitchen guides ("Panduan"). Editorial content that builds trust and search traffic,
// written from the business plan's sourcing and handling standards.

export interface Guide {
  slug: string;
  date: string;
  icon: string;
  id: { title: string; excerpt: string; body: string[] };
  en: { title: string; excerpt: string; body: string[] };
  tag: { id: string; en: string };
}

export const guides: Guide[] = [
  {
    slug: "cara-memilih-kakap-merah-asli",
    date: "2026-10-28",
    icon: "fish",
    tag: { id: "Mengenal ikan", en: "Know your fish" },
    id: {
      title: "Cara membedakan kakap merah asli dari ikan yang mirip",
      excerpt: "Di pasar, tiga jenis ikan dijual dengan nama “kakap merah”. Hanya satu yang benar-benar kakap merah: Lutjanus malabaricus.",
      body: [
        "Di pasar Jakarta, nama “kakap merah” dipakai untuk beberapa jenis ikan. Yang paling sering tertukar adalah Red Bass (Lutjanus bohar) dan humpback red snapper (Lutjanus gibbus). Kakap merah yang kami jual adalah Malabar snapper, Lutjanus malabaricus.",
        "Red Bass adalah ikan karang. Di beberapa perairan, ikan ini berisiko mengandung racun ciguatera. Humpback red snapper lebih kecil, dan dagingnya lebih lembek.",
        "Kenali kakap merah asli dari tubuhnya yang memanjang dan punggungnya yang merah muda cerah, memudar ke perut yang keperakan. Sirip ekornya merah tanpa tepi hitam, dan matanya berukuran sedang. Red Bass berwarna lebih gelap, sirip ekornya bertepi hitam, dan kepalanya lebih tumpul.",
        "Di lelang pukul 03.00, kami memeriksa empat hal pada setiap lot: mata cembung dan jernih, insang merah segar tanpa lendir, daging kenyal yang kembali saat ditekan, dan bau laut, bukan bau amonia. Kami juga mengukur suhu inti ikan dengan termometer tusuk. Lot yang suhunya di atas 4 °C kami tolak.",
        "Di tagihan Anda, setiap jenis ikan tercantum bersama nama ilmiahnya. Itu bukan hiasan. Dengan nama itu, Anda bisa memastikan kami menjual persis yang kami janjikan.",
      ],
    },
    en: {
      title: "How to tell real red snapper from the fish that only looks like it",
      excerpt: "Three different species are sold as “kakap merah” at the market. Only one is actually Lutjanus malabaricus.",
      body: [
        "The trade name “kakap merah” is used loosely in Jakarta. The usual stand-ins are Red Bass (Lutjanus bohar), a reef fish that carries ciguatera risk in some waters, and the humpback red snapper (Lutjanus gibbus), which is smaller with softer flesh. The red snapper we sell is Malabar Snapper, Lutjanus malabaricus.",
        "Look for an elongated body with a bright pink back fading to a silvery belly, a red tail without a black edge, and medium-sized eyes. Red Bass is darker, has a black-edged tail and a blunter head.",
        "At the 3 a.m. auction we check four things per lot: convex, clear eyes; fresh red gills without slime; flesh that springs back when pressed; and a smell of the sea, not ammonia. Core temperature is probed; above 4 °C the lot is rejected.",
        "Your invoice names the species scientifically. That isn't decoration: it is how you hold us to what we sell.",
      ],
    },
  },
  {
    slug: "ukuran-udang-vaname",
    date: "2026-10-26",
    icon: "shrimp",
    tag: { id: "Mengenal produk", en: "Know your product" },
    id: {
      title: "Isi 40–50 atau 60–70 per kg? Cara membaca ukuran udang vaname",
      excerpt: "Ukuran udang ditulis sebagai isi per kg, yaitu jumlah ekor dalam 1 kg. Makin kecil angkanya, makin besar udangnya.",
      body: [
        "Udang vaname dijual menurut isi per kg, yaitu jumlah ekor dalam 1 kg. Isi 40–50 berarti 40 sampai 50 ekor per kg, sekitar 20–25 g per ekor. Isi 60–70 lebih kecil, sekitar 14–17 g per ekor, dan harga per kg-nya lebih murah.",
        "Untuk tumisan dan udang goreng tepung di rumah, isi 60–70 lebih hemat dan cepat matang. Restoran yang menyajikan udang bakar atau udang saus Padang biasanya memilih isi 40–50. Udang yang lebih besar membuat piring tampak lebih penuh.",
        "Waspadai udang yang terasa terlalu berat untuk ukurannya. Sebagian pedagang merendam udang dalam larutan fosfat agar udang menyerap air. Udang kami tidak direndam: berat yang Anda bayar adalah berat udangnya, dan dagingnya tidak berair saat dimasak.",
        "Bila Anda memilih Kupas, udang ditimbang sebelum dikupas, karena kepala dan kulitnya mencapai 35–40% dari berat udang. Harga per kg tetap harga udang utuh, ditambah biaya kupas per kg.",
      ],
    },
    en: {
      title: "Size 40–50 or 60–70? Reading vannamei shrimp sizes",
      excerpt: "The number on shrimp is the count per kilogram. The smaller the number, the bigger the shrimp.",
      body: [
        "Vannamei shrimp are sold by “size”: the number of pieces in one kilogram. Size 40–50 means 40 to 50 shrimp per kg, roughly 20–25 grams each. Size 60–70 is smaller, 14–17 grams, and cheaper per kilogram.",
        "For home stir-fries and battered shrimp, size 60–70 is more economical and cooks fast. Restaurants serving grilled shrimp or Padang sauce usually use 40–50 so the plate looks full.",
        "Beware of shrimp that feel too heavy for their size: some traders soak shrimp in phosphate solution to absorb water. Ours are never soaked; the weight is shrimp weight, and the flesh doesn't weep when cooked.",
        "Our peeling option is weighed before peeling, because shell and head are 35–40% of the weight. The price per kg stays the whole-shrimp price; peeling is added per kg.",
      ],
    },
  },
  {
    slug: "menyimpan-ikan-segar-di-rumah",
    date: "2026-10-22",
    icon: "snow",
    tag: { id: "Dapur rumah", en: "Home kitchen" },
    id: {
      title: "Menyimpan ikan segar di rumah agar tidak amis dan teksturnya terjaga",
      excerpt: "Ikan yang tiba pada suhu 0–4 °C masih layak dimasak dalam 24 jam. Bila dibekukan dengan benar, ikan tahan 2–3 bulan.",
      body: [
        "Begitu kotak tiba, pindahkan ikan ke bagian kulkas yang paling dingin, biasanya rak bawah bagian belakang. Taruh ikan dalam wadah tertutup bersama es gel atau es batu dalam kantong. Suhu idealnya 0–4 °C, sedangkan kulkas rumah rata-rata 5–7 °C, jadi es tambahan sangat membantu.",
        "Bila ikan tidak dimasak hari itu, bekukan sekarang juga, jangan tunggu besok. Keringkan permukaannya dengan tisu, bungkus rapat dengan plastik pembungkus makanan sampai tidak ada udara, lalu masukkan ke kantong plastik berpengunci. Freezer burn (permukaan beku yang kering dan pucat) disebabkan oleh udara, bukan oleh dinginnya freezer.",
        "Cairkan ikan semalaman di rak bawah kulkas. Jangan cairkan pada suhu ruang atau dengan air panas. Pencairan yang lambat menjaga tekstur dan mencegah bakteri tumbuh di permukaan selagi bagian dalam ikan masih beku.",
        "Ikan yang sudah kami siangi atau fillet lebih mudah disimpan. Isi perutnya, sumber bau yang paling cepat muncul, sudah dibuang di meja penyiapan kami.",
      ],
    },
    en: {
      title: "Storing fresh fish at home without smell or loss of texture",
      excerpt: "Fish that arrives at 0–4 °C is good to cook for another 24 hours, or to freeze properly for 2–3 months.",
      body: [
        "As soon as the box arrives, move the fish to the coldest part of the fridge, usually the bottom shelf at the back, in a sealed container with gel ice or bagged ice. Target 0–4 °C; home fridges average 5–7 °C, so the extra ice matters.",
        "If you won't cook it today, freeze it now rather than tomorrow. Pat the surface dry, wrap tightly in cling film until no air remains, then bag it. Air causes freezer burn, not the cold.",
        "Thaw overnight in the fridge, never at room temperature and never with hot water. Slow thawing keeps the texture and stops bacteria growing on the surface while the centre is still frozen.",
        "Fish we have gutted or filleted keeps better because the belly cavity, the fastest source of smell, is already removed at our cleaning table.",
      ],
    },
  },
  {
    slug: "ayam-halal-rphu-nkv",
    date: "2026-10-18",
    icon: "chicken",
    tag: { id: "Standar", en: "Standards" },
    id: {
      title: "Arti RPHU bersertifikat halal dan NKV, dan mengapa restoran perlu menanyakannya",
      excerpt: "Dua dokumen ini membedakan ayam yang bisa Anda pertanggungjawabkan dari ayam yang sekadar murah. Ini arti keduanya.",
      body: [
        "RPHU adalah singkatan dari Rumah Potong Hewan Unggas. Sertifikat halal dari BPJPH memastikan penyembelihan sesuai syariat dan rantai penanganannya terjaga. NKV (Nomor Kontrol Veteriner) membuktikan bahwa rumah potong itu memenuhi standar higiene dan sanitasi Kementerian Pertanian.",
        "Kewajiban sertifikasi halal berlaku bertahap, termasuk untuk usaha mikro dan kecil. Namun, pelanggan Anda tidak menunggu tenggat itu. Bila tamu bertanya “Ayamnya halal?”, restoran perlu bisa menjawab dengan dokumen, bukan hanya dengan keyakinan.",
        "Kami hanya membeli ayam beku dan ayam potong segar dari RPHU yang memiliki kedua dokumen itu. Kami menyimpan salinannya untuk setiap pemasok. Sebagai pemilik akun bisnis, Anda dapat meminta kami menunjukkannya per lot.",
        "Saat dikirim, ayam dikemas dalam kantong tertutup dan ditaruh terpisah dari ikan, tidak pernah dalam es yang sama. Ini penting untuk keamanan pangan, dan juga agar bau ikan dan ayam tidak bercampur di dapur Anda.",
      ],
    },
    en: {
      title: "What halal-certified RPHU and NKV mean, and why restaurants should ask",
      excerpt: "Two documents that separate chicken you can vouch for from chicken that is merely cheap.",
      body: [
        "RPHU is a poultry slaughterhouse. A BPJPH halal certificate confirms slaughter according to Islamic law with an unbroken handling chain; NKV, the Veterinary Control Number, proves the unit meets the Ministry of Agriculture's hygiene and sanitation standards.",
        "Mandatory halal certification is being phased in, including for micro and small businesses, but your customers aren't waiting for the deadline. A restaurant asked “is the chicken halal?” needs to answer with documents, not conviction.",
        "We buy frozen and fresh cut chicken only from slaughterhouses holding both documents, keep copies per supplier, and can show them per lot if your business account asks.",
        "In delivery, chicken travels in sealed liners placed apart from fish, never in the same ice. That is food safety and, just as much, the smell in your kitchen.",
      ],
    },
  },
  {
    slug: "menghitung-biaya-ikan-restoran",
    date: "2026-10-14",
    icon: "fillet",
    tag: { id: "Untuk restoran", en: "For restaurants" },
    id: {
      title: "Harga per kg bukan harga sebenarnya: menghitung biaya ikan untuk restoran",
      excerpt: "Ikan yang 5% lebih murah di pasar bisa 10% lebih mahal di piring setelah ikan yang ditolak, susut, dan jam kerja ikut dihitung.",
      body: [
        "Pemilik restoran biasanya membandingkan harga per kg. Padahal, margin menu ditentukan oleh biaya per porsi yang tersaji. Di antara keduanya ada tiga pengurang: ikan yang ditolak saat tiba, susut saat dibersihkan, dan waktu kerja staf.",
        "Di pasar tradisional, ikan yang tidak layak bisa mencapai 5–8% bagi pembeli yang tidak memeriksa setiap ekor. Ukuran yang tidak seragam menambah susut. Kakap 700 g dan 1,4 kg yang sama-sama dijual sebagai “kakap 1 kg” menghasilkan jumlah fillet yang berbeda.",
        "Lalu soal waktu. Perjalanan ke Muara Baru pukul 03.00 menyita 2–3 jam kepala dapur atau pemilik, setiap hari. Dengan upah standar di kota, nilainya Rp80.000–120.000 per hari, belum termasuk bensin dan parkir.",
        "Cara kami: ukuran tertulis jelas, ikan ditimbang setelah disiapkan, jenis ikan tercantum di tagihan, dan pesanan diantar pukul 05.00–08.00. Harga per kg kami memang 5–10% di atas pasar, tetapi biaya per porsinya biasanya lebih rendah. Minta sampel, lalu hitung sendiri dengan menu Anda.",
      ],
    },
    en: {
      title: "Price per kg isn't the real price: costing fish for a restaurant",
      excerpt: "Fish that is 5% cheaper at the market can be 10% dearer on the plate once rejects, trim and labour are counted.",
      body: [
        "Restaurant owners usually compare price per kilogram. What sets menu margin is cost per plated portion, and between the two sit three deductions: fish rejected on arrival, loss during cleaning, and staff time.",
        "Rejects at traditional markets run 5–8% for buyers who don't inspect every fish. Inconsistent size grades add trim: a 700 g and a 1.4 kg snapper both sold as “1 kg snapper” give different fillet yields.",
        "Then time: the 3 a.m. trip to Muara Baru takes a head chef or owner 2–3 hours, every day. At city wages that is Rp 80–120 thousand a day before fuel and parking.",
        "Our way: written size grades, weighed after preparation, species-named invoices, delivered 05:00–08:00. Our per-kg bill is indeed 5–10% above the market; cost per portion is usually lower. Ask for a sample and run the numbers with your own menu.",
      ],
    },
  },
  {
    slug: "isi-freezer-seminggu",
    date: "2026-10-10",
    icon: "box",
    tag: { id: "Dapur rumah", en: "Home kitchen" },
    id: {
      title: "Mengisi freezer untuk seminggu: lima protein, lima malam, satu pesanan",
      excerpt: "Udang kupas, fillet dori, dada ayam, sosis, dan sayap ayam: rencana makan malam yang tidak bergantung pada belanja harian.",
      body: [
        "Keluarga yang sibuk jarang kekurangan niat untuk memasak. Yang sering kurang adalah bahan yang siap diolah pukul 18.00. Freezer yang terisi dengan tepat menutup celah itu.",
        "Senin: udang kupas ditumis dengan bawang putih dan kecap. Hanya 12 menit dari freezer ke meja makan, asal sudah dicairkan di kulkas sejak pagi. Selasa: fillet dori goreng tepung, atau dipanggang dengan perasan jeruk nipis.",
        "Rabu: fillet dada ayam untuk ayam katsu atau ayam geprek. Kamis: sosis dan telur untuk nasi goreng kilat. Jumat: sayap ayam panggang kecap.",
        "Aturannya hanya satu: cairkan di rak bawah kulkas, bukan di meja dapur. Keluarkan bahan untuk besok sambil Anda merapikan dapur malam ini.",
        "Kotak Freezer Keluarga kami berisi empat dari lima bahan itu, dengan harga lebih murah daripada membeli satuan. Kotak dikirim dalam kantong berinsulasi terpisah agar tetap beku sampai di depan pintu Anda.",
      ],
    },
    en: {
      title: "Stocking the freezer for a week: five proteins, five dinners, one order",
      excerpt: "Peeled shrimp, dori fillet, chicken breast, sausages and wings: a dinner plan that doesn't depend on daily shopping.",
      body: [
        "Working families rarely lack the will to cook; what's missing is an ingredient ready at six in the evening. A properly stocked freezer closes that gap.",
        "Monday: peeled and deveined shrimp stir-fried with garlic and sweet soy, 12 minutes from freezer to table if thawed in the fridge since morning. Tuesday: dori fillet, battered or baked with lime. Wednesday: breast fillet for katsu or geprek. Thursday: sausages and eggs for a quick fried rice. Friday: soy-glazed roasted wings.",
        "One rule: thaw in the fridge, not on the counter. Take out tomorrow's ingredient while you tidy the kitchen tonight.",
        "Our Family Freezer Box holds four of those five ingredients for less than buying them separately, and arrives in a separate insulated bag so it stays frozen to your door.",
      ],
    },
  },
];

export function getGuide(slug: string): Guide | undefined {
  return guides.find((g) => g.slug === slug);
}

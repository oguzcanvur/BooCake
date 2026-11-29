# BooCake: Two Bakers (2 oyunculu ortak hikâye modu)

Ekip kararı (Kasım 2026): iki farklı cihazdan, aynı dükkânda birlikte oynanan ortak (co-op) hikâye modu. Oyun GitHub Pages'te kalır; cihazlar arasındaki anlık mesajları Supabase Realtime taşır.

## Kararlar
- **Mod:** ortak oyun, 2 oyuncu, aynı dükkân.
- **Roller:**
  - **Fırıncı:** hamur kâseleri ve fırınlar.
  - **Süsleyici:** krema ve süs.
  - Tabaklar, tepsi, çöp ve müşteriye servis iki oyuncuya ortak.
  - Ev sahibi rolünü lobide seçer, arkadaşı diğer rolü alır.
- **Hikâye:** kampanyanın 5 gecesi, iki fırıncıya göre ayarlanmış hâliyle oynanır: daha sık müşteri, daha yüksek hedef. Her gecenin giriş kartında kısa bir hikâye metni çıkar. Metinler `text.ts`'te (`T.coopStory`), sayılar `gameConfig.ts`'te (`CONFIG.coop`).
- **Mutfak:** herkese aynı: 2 fırın, 4 tabak, sarımsak ve güvenlik yok. Kampanyada satın alınanlar co-op'a taşınmaz.
- **Vampir:** sırayla oyunculardan birini ısırır (2 sn), o sırada diğer oyuncu dükkânı yürütür.
- **Bağlantı:**
  - Servis: Supabase projesi `BooCake` (bölge Tokyo).
  - Kodda yalnızca herkese açık **publishable key** var (`src/net/coop.ts`).
  - Bir mesaj iki cihaz arasında gidip gelirken ~180 ms sürüyor (ölçüldü).
  - Tablo ya da veritabanı kullanılmıyor; yalnızca Realtime "broadcast" ve "presence".

## Nasıl çalışır
1. **Lobi:** Menü → **Play together**.
   - **Ev sahibi:** "Host a game" ile 4 harfli bir oda kodu ve bir davet linki alır (`…/BooCake/?room=K7QX`).
   - **Arkadaş:** linki açar ya da "Join with code" ile kodu ekrandaki harf düğmeleriyle girer; klavye gerekmez.
   - Ev sahibi geceyi ve rolünü seçip **Start**'a basar.
2. **Ev sahibi otoritedir:**
   - Ev sahibinin `NightScene`'i oyunu gerçekten çalıştırır: müşteriler, sabır, fırınlar, para, özel canavarlar.
   - İkinci oyuncunun tıklamaları hamle olarak ev sahibine gider (`act`: `dough`, `move`, `frost`, `top`, `trash`, `serve`).
   - Ev sahibi hamleyi kontrol edip uygular (rol izni dahil). Ardından saniyede 10 kez ve her hamleden hemen sonra güncel durumu gönderir (`snap`).
   - Önemli anlar ayrı olay olarak gider (`ev`): para, yanlış kek, kızgın giden müşteri, ısırık, hırsız, gecenin sonu.
3. **İkinci oyuncunun ekranı** aynı sahnenin "ayna" hâlidir:
   - Kendi seçimini ve sürükleme işini kendi yapar.
   - Masadaki her şeyi ev sahibinden gelen duruma göre çizer.
   - Aradaki boşlukta fırınları ve sabır çubuklarını kendisi ilerletir, akıcı görünsün diye.
4. **Durdurma:** biri durdurursa ikisi birden durur; biri devam ettirince ikisi devam eder.
5. **Kopma:**
   - Arkadaş giderse oyun iki tarafta da durur ve "Waiting for your partner" yazar.
   - Aynı linkle geri gelince ev sahibi ona gecenin o anki hâlini gönderir ve devam edilir.
6. **İlerleme:** co-op ilerlemesi (açılan gece, yıldızlar) ev sahibinin tarayıcısında saklanır (`coopProgress`).
7. **Çevrimdışı:** tek dosyalık `BooCake.html` internetsiz açılırsa lobi "Can't connect" der; tek kişilik oyun etkilenmez.

## Aşamalar
1. Hamle katmanı: `NightScene`'de oyuncu hamleleri ile etkileri ayrılır; tek kişilik oyun aynı kalır.
2. Ağ katmanı (`src/net/coop.ts`) ve lobi (`CoopScene`).
3. Ortak gece: roller, ayna, durum senkronu, olaylar, durdurma ve kopma.
4. Hikâye metinleri, co-op özeti ve ilerleme.
5. Test: iki başsız tarayıcıyla, sonra gerçek cihazlarla (telefon + dizüstü, okul ağı).

## Sınırlar
- Ücretsiz Supabase projesi 7 gün hiç kullanılmazsa duraklar. Sunumdan önce panele girip gerekiyorsa **Restore** denmeli.
- Hile koruması yok, gerek de yok (ortak oyun, skor tablosu yok).
- Arkadaşın tıklamaları ~0,2 sn gecikmeyle görünür. Kendi tıklamanın sesi ve kâse zıplaması anında olur.

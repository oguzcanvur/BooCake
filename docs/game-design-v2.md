# BooCake: Oyun Tasarım Dokümanı (v2)

> Ekip tarafından yazılan sürümün (2026-11-18) oyunun güncel haline göre güncellenmiş hali (2026-12-21, Claude). Eski metin git geçmişindedir.
> Önceki özet [game-design.md](game-design.md) ile çelişirse bu doküman geçerlidir.

## 1. Bağlam
- **Ders:** CENG 361 – Innovative Game Design (Activity 3: Game Concept Design)
- **Ekip:** 3 kişi
- **Kısıt:** Ekibin vakti çok az (vize, final, bitirme projesi). Oyun küçük, bitmiş ve sunulabilir olmalı. Fazla özellik yerine az ama düzgün çalışan özellik tercih edilir.
- **Sunum:** Sınıfta bir dizüstü bilgisayardan, tarayıcıda açılarak gösterilecek.

## 2. Oyunun Özeti
BooCake, canavarlara özel bir cupcake dükkânı işlettiğin, zamana karşı sipariş hazırlama oyunudur. Canavar müşteriler gelir ve istedikleri cupcake'i (hamur + krema + süs) sipariş eder. Oyuncu cupcake'i pişirir, süsler ve müşteriye verir. Geç kalırsan müşteri sinirlenir ve daha az bahşiş verir. Özel canavarlar ortalığı karıştırır: vampir ısırır, hırsız kek çalar, ejderha kek yakar, hayalet keki tutamaz.

- **Tagline:** Bake cupcakes for monsters before they get angry!
- **Platform:** Web tarayıcısı (fare; telefonda dokunmatik)
- **Oyuncu sayısı:** 1; "Two Bakers" modunda 2 (iki ayrı cihaz)
- **Hedef kitle:** 10 yaş ve üzeri, casual oyuncular
- **Uzunluk:** 7 gecelik kampanya; bir gece 60–120 saniye

## 3. Oynanış Türleri (Kinds of Play – Macklin & Sharp, Bölüm 3)

| Sıra | Tür ve alt tür | Oyundaki rolü |
|------|----------------|---------------|
| 1. Ana | Skill-Based: Combined | Hızlı tıklama (el becerisi) + siparişleri akılda tutma, fırını yönetme (zihinsel) |
| 2. İkincil | Chance & Uncertainty: Strategic | Özel canavarlar rastgele gelir; oyuncu parasını sarımsak/güvenliğe harcayarak önlem alır |
| 3. Üçüncül | Whimsical: Silly | Isıran vampir, kek çalan hırsız, keki içinden düşüren hayalet |
| 4. Ekstra | Role-Playing: Progression | Dükkân sahibi rolü; geceler ilerledikçe yeni canavarlar ve malzemeler açılır |

**Tasarım ilkesi ("baharat" metaforu):** Oyunun omurgası beceridir. Şans ve komiklik tat katar ama oyuncunun kontrolünü elinden almamalı. Bir özel canavar oyuncuyu asla tek başına yenilgiye sürüklememeli.

## 4. Ekran Düzeni
Tek sabit ekran, 16:9 (1280×720 tasarlanır, pencereye göre ölçeklenir).

- **Üst çubuk:** gece, saat, kazanılan para / hedef, durdurma ve ses düğmeleri.
- **Müşteriler:** tezgâhın arkasında, sipariş fişi ve sabır çubuğuyla (en fazla 3).
- **Çalışma tezgâhı (iki kat):** hamur masaları ve kâseler, fırınlar, hazır tepsi (2 yer), tabaklar, krema torbaları, süs kavanozları, çöp kutusu.

## 5. Kontroller
- Tıkla: seç, sonra hedefe tıkla.
- Sürükle-bırak: keki fırından, tabaktan ya da tepsiden müşteriye, tabağa, tepsiye veya çöpe sürükleyebilirsin.
- P / Esc: durdur.

## 6. Cupcake Sistemi

### 6.1 Malzemeler

| Katman | İlk geceden | 2. gecede eklenen | 3. gecede eklenen |
|--------|-------------|-------------------|-------------------|
| Hamur | Vanilla, Chocolate, Strawberry | Red Velvet | Lemon, Matcha |
| Krema | Strawberry, Pistachio, Blueberry | Vanilla, Chocolate | Caramel |
| Süs | Sprinkles, Eyes, Spiders | Cherry, Bats | Ghosts |

3. geceden itibaren 6 × 6 × 6 = 216 tarif.

### 6.2 Hazırlama akışı
1. Hamur kâsesine tıkla: hamur boş fırına girer.
2. Kek 4,25 saniyede pişer, 10 saniyede yanar.
3. **Perfect:** kek 4,25–5,75 saniye arasında (çubuktaki altın bölge) çıkarılırsa servis edilince +$2 kazandırır.
4. Pişen keke tıkla: boş tabağa geçer.
5. Önce krema, sonra süs eklenir.
6. Cupcake müşteriye verilir ya da tepside bekletilir (süslenmemiş kek de bekleyebilir).

### 6.3 Yanık kek
Süslenemez ve verilemez; yalnızca çöpe atılır.

## 7. Müşteriler

### 7.1 Geliş
Tezgâhta 2 ya da 3 yer açıktır. Müşteri akışı her gece sakin başlar, hızlanır ve sonda kısa bir zirve yapar. Normal müşteriler: zombi, mumya, kurt adam, cadı.

### 7.2 Sabır ve ruh hali

| Sabır | Ruh hali |
|-------|----------|
| %50'nin üstü | Mutlu |
| %20–50 | Huzursuz |
| %20'nin altı | Sinirli |
| %0 | Kızgın şekilde gider, para vermez |

### 7.3 Ödeme
Doğru cupcake $5 + bahşiş (mutlu +$5, huzursuz +$2, sinirli $0).

### 7.4 Yanlış sipariş
Müşteri yanlış cupcake'i alır, sinirlenip para ödemeden gider. (1. gecenin rehber müşterisi gitmez, yalnızca sabrı %20 düşer.)

### 7.5 Sürpriz sipariş
2. geceden itibaren normal müşterilerin %15'i "Surprise me!" der; bitmiş ve yanmamış her cupcake kabul edilir.

## 8. Özel Canavarlar
Kampanyada özel canavarlar rastgele değil, her gecenin planındaki anlarda gelir. Gece başındaki kartta gelecekleri saat (hırsız için kaç kez geleceği) yazar.

| Canavar | İlk gece | Davranış | Karşı önlem |
|---------|----------|----------|-------------|
| Hayalet | 2 | Cupcake içinden düşer ama tam öder; sabrı yavaş azalır | Gerekmez |
| Vampir | 3 | Isırır: 3 saniye tıklanamaz, fırın çalışmaya devam eder | Sarımsak |
| Hırsız | 4 | Hazır cupcake çalar; yoksa bir krema torbası alır (o gece kullanılamaz) | Güvenlik görevlisi (yakalar, +$5) |
| Ejderha | 6 | Her gelişinde tabaktaki ya da tepsideki bir cupcake'i yakar | Yok |

## 9. Dükkân (Geceler Arası)

| Ürün | Fiyat | Etkisi |
|------|-------|--------|
| Sarımsak | $30 | Vampir ısırmaz (tek gecelik) |
| Güvenlik görevlisi | $40 | Hırsız yakalanır (tek gecelik) |
| Ek fırın | $50 | 2. fırın (kalıcı) |
| Ek tabak | $30 | En fazla 2 kez (kalıcı) |
| Turbo fırın | $55 | Fırınlar 1,4 kat hızlı (kalıcı) |

Ayrıca yıldızlarla açılan süslemeler vardır (cupcake kâğıdı, tabak rengi, tezgâh örtüsü, dekorlar); oyunu etkilemez.

## 10. Geceler ve Zorluk

| Gece | Ad | Süre | Hedef | Sabır | Özel canavarlar |
|------|----|------|-------|-------|-----------------|
| 1 | Opening Rehearsal (rehberli) | 60 sn | $15 | 80 sn | yok |
| 2 | Ghost Shift | 100 sn | $25 | 74 sn | hayalet |
| 3 | Blood Moon | 105 sn | $30 | 68 sn | + vampir |
| 4 | Sticky Fingers | 105 sn | $36 | 64 sn | + hırsız |
| 5 | Midnight Rush | 110 sn | $42 | 60 sn | hayalet, vampir, hırsız |
| 6 | Full Moon | 115 sn | $48 | 58 sn | + ejderha |
| 7 | Halloween Party | 120 sn | $58 | 56 sn | hepsi |

- Hedef, o gece kazanılan para içindir. **Yıldız:** hedefin %100 / %130 / %160'ı.
- Hedefe ulaşılamazsa gece tekrar oynanır.
- Para cüzdana ilk geçişte ya da yıldız rekoru kırılınca eklenir.
- 7. gece geçilince Halloween partisi (final ekranı).

## 11. Ekranlar ve Modlar
- **Ekranlar:** açılış, menü, gece haritası, nasıl oynanır, gece (giriş kartı), gece özeti, dükkân, final, skor tablosu.
- **Midnight League:** günlük 2 dakikalık yarış; aynı gün herkese aynı müşteri sırası, çevrimiçi skor tablosu.
- **Two Bakers:** iki cihazla ortak oyun; biri fırıncı, biri süsleyici.

## 12. Görsel ve Ses Tarzı
- Korkutucu değil, sevimli-ürkütücü; yumuşak pastel renkler, sıcak bir dükkân.
- Ekibin görselleri (kaynaklar: [CREDITS.md](../CREDITS.md)) ve kodla çizilen arayüz.
- Ses efektleri, karakter sesleri ve kodla üretilen yumuşak bir Halloween müziği.

## 13. Teknik
- Phaser + TypeScript + Vite. `npm run build` çift tıklayınca açılan tek bir `BooCake.html` üretir; web sürümü GitHub Pages'te yayınlanır.
- Two Bakers ve skor tablosu internet ister (Supabase).
- İlerleme tarayıcıda saklanır.
- Sayısal değerler `src/data/gameConfig.ts` içindedir.

## 14. Kapsam
Yukarıda anlatılanların hepsi oyunda vardır. Frankenstein (iki cupcake isteyen müşteri) yapılmadı.

## 15. Derste Kullanılacak Pitch (60 saniye)
"Our game BooCake is a cupcake shop for monsters. In this game, skill meets strategic chance. The player tries to reach the daily money goal by baking and serving cupcakes fast. What makes it unique is silly monsters: a biting vampire, a cupcake thief, a fire-breathing dragon and a clumsy ghost. We designed this game for ages 10+ casual gamers."

## 16. Özgünlük Notu
BooCake, "zamana karşı yemek servisi" türünde özgün bir oyundur. Var olan belirli bir oyunun karakterleri, görselleri, isimleri veya bölümleri kopyalanmamalıdır. Oyunun özgün tarafı canavar müşteriler ve onların kurallara kattığı komik kaos (ısırma, çalma, içinden düşürme) ile bunlara karşı alınan stratejik önlemlerdir.

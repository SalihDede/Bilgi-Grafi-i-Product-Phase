# UI Dokümantasyonu — Bilgi Grafı Ürün Fazı (Research Studio)

Bu doküman, projenin arayüzünde (UI) ne olduğunu, ne eklendiğini, kullanıcının neler
yapabileceğini, hangi bileşenlerin nasıl bağlandığını ve neler yapılabileceğini
detaylıca açıklar.

---

## 1. Projenin Amacı (Özet)

Bu uygulama, bir metin paragrafından **bilgi grafı tripletleri** (özne–ilişki–nesne /
*baş – ilişki – uç*) çıkaran ve **farklı çıkarım stratejilerini yan yana karşılaştıran**
bir araştırma stüdyosudur ("Research Studio" / "Empirical Canvas").

Kullanıcı bir metin girer, farklı **kaynak (KG)**, **prompt tekniği**, **embedding** ve
**ontoloji dili** kombinasyonlarını seçer, her kombinasyonu bir "slot" olarak çalıştırır
ve sonuçları kart + grafik + tablo üzerinden kıyaslar. İsteğe bağlı bir **referans
(ground truth)** JSON'u yükleyerek Precision / Recall metriklerini görür.

---

## 2. Teknoloji Yığını

| Katman | Teknoloji |
|---|---|
| Frontend | React 19 + Vite 6, saf CSS (CSS değişkenleri) |
| Görselleştirme | `d3-force` (arka plan animasyonu), Pyvis (backend'den iframe HTML) |
| Backend | FastAPI (Python), httpx, pydantic |
| LLM | OpenRouter üzerinden (varsayılan: `google/gemini-2.5-flash-lite`) |
| Graf üretimi | Pyvis `Network` → HTML string |

**Bağlantı:** Vite dev sunucusu `/api` isteklerini `http://127.0.0.1:8000` (FastAPI)
adresine proxy'ler ([frontend/vite.config.js](frontend/vite.config.js)). Backend CORS'ta
`http://localhost:5173`'e izin verir.

---

## 3. Mimari ve Bağlantılar (Frontend ↔ Backend)

```
┌──────────────────────── Frontend (React, :5173) ────────────────────────┐
│  App.jsx (durum yönetimi + layout)                                       │
│   ├── GraphCanvas.jsx     → arka plan d3-force animasyonu (dekoratif)     │
│   ├── Sidebar (aside)     → prompt/source/embedding/ontoloji/model seçimi │
│   │                         + Reference (ground truth) import             │
│   ├── ResultCard.jsx      → her slot için sonuç kartı + modal graf gezgini│
│   │     └── KGGraph.jsx   → /api/visualize iframe (Pyvis HTML)            │
│   └── TripleComparisonTable.jsx → tüm slotların triple matrisi           │
└──────────────────────────────────────────────────────────────────────────┘
                │ fetch (/api proxy)
                ▼
┌──────────────────────── Backend (FastAPI, :8000) ───────────────────────┐
│  GET  /api/models     → kullanılabilir LLM modelleri (JSON dosyasından)  │
│  POST /api/extract    → metinden triplet çıkarımı (kg_type'a göre dallar) │
│  POST /api/visualize  → tripletlerden Pyvis HTML grafiği döndürür         │
└──────────────────────────────────────────────────────────────────────────┘
```

### API Sözleşmeleri

**`GET /api/models`** → `[{ id, label }]`
Sidebar'daki "Model Selection" dropdown'ını doldurur.

**`POST /api/extract`** — Gönderilen gövde:
```json
{
  "text": "...",
  "model": "google/gemini-2.5-flash-lite",
  "prompt_type": "temel | ape | dspy | textgrad",
  "kg_type": "wikipedia | wicontic | kggen",
  "embedding_model": "contriever | bge_m3 | turkish_e5_large | turkish_sbert_mean_nli_stsb | mft_random",
  "ontology_language": "en | tr"
}
```
Dönen: `{ "triplets": [...], "highlight": [...] }`
- `wikipedia` ve `kggen` için prompt tekniği (temel/ape/dspy/textgrad) backend'de farklı
  pipeline'lara dallanır.
- `wicontic` için ayrı bir Wikontic servisine (`WIKONTIC_URL`, varsayılan `:8001`) proxy
  yapılır ve İngilizce alan adları (`subject/relation/object`) Türkçe alanlara
  (`baş/ilişki/uç`) çevrilir.
- `highlight` = baş varlıkların benzersiz listesi (grafikte yeşil vurgulanır).

**`POST /api/visualize`** — `{ triplets, highlight }` → Pyvis tabanlı HTML (iframe içine
gömülür). Vurgulu düğümler yeşil (`#B2CD9C`), normal düğümler gri (`#C7C8CC`), kenarlar
siyah.

---

## 4. Tasarım Sistemi (Design System)

### Renk değişkenleri ([index.css](frontend/src/index.css))
| Token | Değer | Kullanım |
|---|---|---|
| `--surface` | `#eef6f4` | Ana arkaplan |
| `--surface-panel` | `#e6eefb` | Sidebar paneli |
| `--surface-card` | `#ffffff` | Kartlar |
| `--text` | `#1b2523` | Ana metin |
| `--muted` | `#707976` | İkincil metin |
| `--primary` | `#04e2c9` | Turkuaz vurgu (ikonlar, aktif durumlar) |
| `--secondary` | `#488177` | İkincil yeşil |
| `--tertiary` | `#ffd85e` | Sarı aksan |
| `--blue` | `#2467d8` | Marka mavisi (logo, graf düğümleri) |
| `--ambient-shadow` | yumuşak gölge | Kart/panel gölgeleri |

### Tipografi
- **Inter** (gövde, 400–900) ve **Manrope** (700/800, marka logosu) — Google Fonts.

### Layout
- CSS Grid: `260px` sabit sidebar + esnek ana içerik (`.app-shell`).
- Arka planda radial-gradient + d3-force canvas (opaklık 0.38; metin girilince 0'a solar).

---

## 5. Bileşen Bileşen UI Özellikleri

### 5.1 GraphCanvas ([GraphCanvas.jsx](frontend/src/GraphCanvas.jsx))
Dekoratif, etkileşimli arka plan animasyonu.
- 4 düğüm grubu (`GROUPS`): **Veri Toplama**, **LLM**, **Doğrulama**, **Sonuç** — projenin
  pipeline'ını temsil eder (Wikipedia/Wikidata/Akademik, LLM/Triple Çıkarım/APE-DSPy,
  Wikontic/Ontoloji Doğrulama/Maliyet Optimizasyonu, Varlık Tekilleştirme/Bilgi Grafı/22M+ Triple).
- d3-force simülasyonu: link, charge, collide kuvvetleri; her grubun sabit hızda hareket
  eden bir "anchor"ı var; duvarlardan ve UI kutusundan yansır.
- **Etkileşim:** Düğümler fareyle **sürüklenebilir** (grab/grabbing imleci). UI üstündeyken
  sürükleme devre dışı.
- Metin girilince (`isActive`) canvas yumuşakça gizlenir.

### 5.2 Sidebar — "Research Studio" ([App.jsx](frontend/src/App.jsx))
Sol panelde deney kurulumu:
- **Marka kilidi:** "Research / Studio" logosu.
- **Experiment Setup** kartı (sürüm: `v2.4.1-alpha`).
- **Reference Triples / Ground Truth** import bölümü:
  - JSON dosyası seçme **veya sürükle-bırak** (dropzone, `drag-active` durumu).
  - Yüklenince dosya adı + triple sayısı + atlanan satır sayısı gösterilir.
  - `×` ile temizlenir. Hata mesajı gösterimi.
- **Prompt Tech** segmented seçici: Temel Prompt / APE / DSPy / TextGrad.
- **Source** segmented seçici: KG-GEN / Wicontic / Wikipedia.
- **Wicontic seçilince koşullu açılan alanlar:**
  - **Ontology:** English / Turkish.
  - **Embedding Model** dropdown: Contriever / BGE-M3 / Turkish E5 / MFT Random.
  - Turkish ontoloji seçilince embedding otomatik `Turkish E5`'e kilitlenir (dropdown disabled).
- **Selected workflow** özeti: seçili prompt / source / embedding-ontoloji satırları.
- **Model Selection** dropdown: backend'den gelen LLM modelleri.

### 5.3 Ana Sayfa (main / page) ([App.jsx](frontend/src/App.jsx))
- **Topbar:** "Overview" sekmesi + **Run Comparison** butonu (metin boşsa disabled).
- **Hero:** "Empirical Canvas" başlık + alt açıklama + özet pill'leri (Active Slots, Limit X/3).
- **Input Paragraph / Research Text:**
  - Textarea (maks. **300 karakter**), karakter sayacı (limitte kırmızı) ve yaklaşık token
    sayısı (`uzunluk/4`).
  - Türkçe örnek placeholder (Atatürk'ün Gençliğe Hitabesi).
- **Run Comparison** ile `submitted` moduna geçilir; karşılaştırma bölümü açılır.

### 5.4 Karşılaştırma Bölümü (submitted)
- **Performance Summary** metrik şeridi: Total Configs, Completed, Triples, Entities,
  Relations — referans varsa ek olarak **Precision** ve **Recall** (yüzde).
- **Comparison Slots** başlığı + sayaç `X/3` + **Export All** + **Add Slot** butonları.
- **Slots satırı (results-row):** En fazla **3 slot** (A/B/C). Varsa Reference kartı önce.
- Boş slot için "+ Add configured slot" kutusu.
- **Triple Matrix** tablosu (aşağıda).

### 5.5 ResultCard ([ResultCard.jsx](frontend/src/ResultCard.jsx))
Her slot/referans için kart:
- Başlık (KG etiketi veya "Reference / Ground Truth") + slot kicker (Slot A/B/C / REFERENCE).
- **Aksiyonlar:** JSON dışa aktar (indir ikonu, sadece `done`), kartı sil (×).
- **Chip'ler:** prompt etiketi, model, (varsa) embedding ve ontoloji etiketleri; referans
  için "Imported · dosyaadı".
- **İstatistikler:** Triple / Benzersiz Varlık / Benzersiz İlişki sayıları.
- Girdi metni önizlemesi.
- **Durumlar:**
  - `loading`: animasyonlu üç nokta + "Tripletler çıkarılıyor…" (APE/DSPy/TextGrad için
    "İlk çalıştırma 30–60 sn sürebilir" notu).
  - `error`: hata mesajı.
  - `done`: gömülü **KGGraph** mini grafiği + büyüt (expand) butonu.
- **Status barı:** Ready / Running / Error / Queued.
- **Graph Explorer modalı** (portal): büyütünce tam ekran graf + yan panel:
  - Configuration (Entities/Relations/Triples),
  - Highlighted Entities (chip listesi),
  - Top Relations (en sık 4 ilişki ve sayıları).

### 5.6 KGGraph ([KGGraph.jsx](frontend/src/visualization/KGGraph.jsx))
- Tripletleri `POST /api/visualize`'a gönderir, dönen Pyvis HTML'ini `<iframe srcDoc>`
  içinde (`sandbox="allow-scripts"`) render eder.
- Durumlar: loading / error / empty / ready.

### 5.7 TripleComparisonTable ([TripleComparisonTable.jsx](frontend/src/TripleComparisonTable.jsx))
- Tüm tamamlanmış slotların tripletlerini **tek matriste** birleştirir (büyük/küçük harf,
  Türkçe locale ve boşluk normalize edilerek anahtarlanır).
- **Filtreler:** All / Same (>1 slotta var) / Different (1 slotta) / Reference Match
  (referans varsa).
- Sütunlar: Match rozeti (`n/toplam` + Ref ✓/-), Reference (Var/-), Baş, İlişki, Uç, Tip
  (baş_tipi/uç_tipi) ve her slot için Var/- hücresi.
- Eşleşme sayısına göre sıralı; boş filtrede uyarı.

### 5.8 triplesIO ([utils/triplesIO.js](frontend/src/utils/triplesIO.js))
- `parseImportedTriples`: Esnek JSON içe aktarma. Dizi ya da `triplets`/`data` alanı kabul
  eder; alan adı **alias**'ları (baş/bas/subject/head/source vb.) destekler; geçersiz
  satırları atlar; `qualifiers` ve `kaynak_cumle` normalize eder.
- `downloadJson`: Blob ile dosya indirme.

### 5.9 PlusGraph ([PlusGraph.jsx](frontend/src/PlusGraph.jsx))
- Şu an **App'e bağlı değil** (import edilmiyor) — eski/alternatif bir slot ekleme bileşeni.
  Potansiyel ölü kod.

---

## 6. Kullanıcı Ne Yapabilir? (Akışlar)

1. **Metin girer** (maks. 300 karakter) — token/karakter sayısını canlı görür.
2. **Konfigürasyon seçer:** prompt tekniği, kaynak (KG), gerekiyorsa ontoloji dili +
   embedding, ve LLM modeli.
3. **"Run Comparison"** ile karşılaştırma moduna geçer.
4. **"Add Slot"** ile seçili konfigürasyonu bir slot olarak çalıştırır (en fazla 3 slot).
   Farklı konfigürasyonlarla 3 farklı sonucu yan yana üretebilir.
5. **Referans (ground truth) JSON yükler** (seç veya sürükle-bırak) → Precision/Recall
   ve "Reference Match" filtresini görür.
6. **Her kartı inceler:** istatistikler, mini graf, büyütülmüş graf gezgini, top relations.
7. **Triple Matrix**'te tüm slotları satır satır kıyaslar, filtreler.
8. **Dışa aktarır:** tek kart JSON'u veya **Export All** ile referans+tüm slotları içeren
   "comparison-bundle" JSON'u indirir.
9. **Arka plan grafiğiyle** oynar (düğümleri sürükler) — dekoratif.
10. **Kart silme / referans temizleme** ile çalışmayı düzenler.

---

## 7. Eklenenler / Yapılanlar (Bu UI'da Mevcut)

- Çok-slotlu (3'e kadar) **karşılaştırma stüdyosu** ve canlı performans özeti.
- **Reference / ground truth** import (dosya + drag-drop) ve **Precision/Recall** hesabı.
- Esnek JSON **import/export** (alias destekli okuma, normalize, bundle export).
- **Pyvis tabanlı interaktif graf** (kart içi + tam ekran modal gezgin).
- **Koşullu form mantığı:** Wicontic → ontoloji/embedding alanları; TR ontoloji → embedding
  kilidi.
- **d3-force dekoratif arka plan** (pipeline temalı, sürüklenebilir).
- Tutarlı **tasarım sistemi** (CSS değişkenleri, Inter/Manrope, segmented kontroller, chip'ler).
- Yükleniyor/hata/boş **durum yönetimi** her seviyede.

---

## 8. Yapılabilecekler / İyileştirme Önerileri

**İşlevsel**
- Slot limiti (3) yapılandırılabilir veya kaldırılabilir; tarihçe/karşılaştırma kaydetme.
- Triple matrisini **CSV/Excel** olarak dışa aktarma; tabloda arama/sıralama.
- Karakter limitini (300) artırma veya backend'in desteklediği uzun metinler için kademeli işleme.
- Per-triple **kaynak cümle (kaynak_cumle)** ve **qualifiers** gösterimi (veri var, UI'da gösterilmiyor).
- Aynı metni tek tıkla **tüm prompt teknikleriyle** otomatik çalıştıran "batch" modu.
- Graf modalında düğüm tıklayınca ilgili tripletleri vurgulama (graf ↔ tablo etkileşimi).

**Kalite / Bakım**
- Kullanılmayan **PlusGraph.jsx**'i kaldırma veya entegre etme.
- **TypeScript**'e geçiş (şu an JSX + alias bazlı esnek tipler).
- `localStorage` ile son konfigürasyon/metin **kalıcılığı**.
- API hatalarında **retry** ve daha açıklayıcı geri bildirim.
- **Erişilebilirlik:** dropzone klavye desteği, modal odak tuzağı (focus trap), kontrast denetimi.
- **Mobil/responsive** düzen (şu an sabit 260px sidebar masaüstüne göre).
- Backend `/api/models` listesi çoklu model içeriyor — yeni modellerle hata/boş yanıt durumlarını test etme.

**UX / Görsel**
- Karanlık tema (token altyapısı buna uygun).
- Slot'lara renk kodu/rozet vererek tablo–kart eşleşmesini güçlendirme.
- Precision/Recall için F1 ve görsel (bar/donut) metrik gösterimi.

---

## 9. Önemli Dosya Haritası

| Dosya | Rol |
|---|---|
| [frontend/src/App.jsx](frontend/src/App.jsx) | Ana durum, layout, sidebar, akış kontrolü |
| [frontend/src/GraphCanvas.jsx](frontend/src/GraphCanvas.jsx) | Dekoratif d3-force arka plan |
| [frontend/src/ResultCard.jsx](frontend/src/ResultCard.jsx) | Slot/referans kartı + graf modalı |
| [frontend/src/visualization/KGGraph.jsx](frontend/src/visualization/KGGraph.jsx) | Pyvis iframe grafiği |
| [frontend/src/TripleComparisonTable.jsx](frontend/src/TripleComparisonTable.jsx) | Triple matrisi/karşılaştırma |
| [frontend/src/utils/triplesIO.js](frontend/src/utils/triplesIO.js) | JSON import/export yardımcıları |
| [frontend/src/PlusGraph.jsx](frontend/src/PlusGraph.jsx) | (Kullanılmıyor) eski slot bileşeni |
| [frontend/src/index.css](frontend/src/index.css) | Tasarım token'ları + tipografi |
| [frontend/src/App.css](frontend/src/App.css) | Tüm bileşen stilleri (~1469 satır) |
| [frontend/vite.config.js](frontend/vite.config.js) | `/api` proxy → :8000 |
| [backend/main.py](backend/main.py) | FastAPI endpoint'leri (models/extract/visualize) |
| [backend/visualization/graph.py](backend/visualization/graph.py) | Pyvis HTML üretimi |

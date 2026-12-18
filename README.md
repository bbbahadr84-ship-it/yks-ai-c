# YKS AI COACH · Android · v0.3.1

Tek kullanıcı için hazırlanmış, Android öncelikli ve yerel-veri odaklı YKS çalışma uygulaması. İlk çalışma alanı çevrimdışı kullanılabilir. AI sohbeti ve deneme fotoğrafı/PDF okuması için Supabase Edge Function üzerinden AI sunucusu ayrıca yapılandırılır.

## Bu sürümde bulunanlar

- Android odaklı Expo SDK 58 + React Native 0.88 + TypeScript uygulaması.
- İlk açılış profili: 2027 sınav yılı, sayısal ilk 100 bin hedefi, 5 saat varsayılan çalışma süresi, TYT Matematik ağırlığı, Türkçede paragraf odağı, AYT Fen açık ve AYT Matematik kapalı.
- Kaynak PDF'deki 19 ders posteri ve konu kataloğu. Konu adları PDF'nin poster tablolarından aktarılmıştır; doğrulanabilen 2018–2026 toplamları kayıtlıdır.
- Konu durumu, 1–5 güven seviyesi ve çalışma listesine konu ekleme/çıkarma. AI/yerel plan yenilemesinde aynı gün tamamlanan görevler korunur.
- Günlük yerel plan üretimi; konu durumu, güven puanı, günlük süre veya görev tamamlanması değiştiğinde tamamlanan işleri koruyup kalan programı cihazda otomatik yeniden düzenleme.
- TYT ve AYT deneme sonuçlarını elle kaydetme. Doğru + yanlış + boş toplamı dersin soru sınırını aşamaz. Net = doğru − yanlış / 4.
- Seçilmiş fotoğraf veya PDF'den deneme sonucu okuma. AI'nın çıkardığı sayılar kaydedilmeden önce düzenlenebilir doğrulama ekranında gösterilir.
- Yerel koç değerlendirmesi; AI sunucusu kurulmamışsa uygulama sahte AI yanıtı üretmez.
- Cihaz içi kalıcı kayıt, panoya JSON yedek alma, geri yüklemeden önce güvenlik kontrol noktası oluşturma ve bozuk JSON/bozuk şema için ham kurtarma kopyası. Konu/deneme listesi kaydı cihazda tek sıra hâlinde yazılır.
- AI anahtarı mobil uygulamaya gömülmez. Tek kullanıcı kimliği Edge Function tarafında izin listesiyle kontrol edilir.

## Bilinen sınırlar

- Sıfır hata garantisi hiçbir mobil uygulama için verilemez. Bu kaynak paketi teslim edilirken Android cihaz/emülatör üzerinde gerçek kurulum testi henüz yapılamadı. Kaynak kodu statik sözdizimi ve plan/deneme mantığı testlerinden geçirildi; bunlar gerçek cihaz testinin yerini tutmaz. Bu nedenle APK'nın çalıştığı iddia edilmiyor.
- AI sohbeti ve dosya okuma için kendi Supabase projen, OpenAI API anahtarın ve internet bağlantın gerekir. Bu ayarlar yoksa günlük plan, konu takibi, deneme girişi ve yedekleme yerel olarak çalışır. Varsayılan sunucu modeli GPT-6.2 Sol ve orta akıl yürütme düzeyidir. OpenAI model seçimi rehberi genel amaçlı işler için Sol modelini önerir; GPT-6.3 Astra daha karmaşık işler için daha pahalı bir seçenektir. Standart fiyatlandırmada Sol için 1 milyon giriş/çıkış tokenı sırasıyla 2/10 ABD doları, Astra için 8/40 ABD dolarıdır; gerçek tutar kullanım miktarına ve işlenen dosyalara bağlıdır. [Güncel API fiyatları](https://platform.openai.com/pricing). Model kimliği yalnızca sunucu sırrı `OPENAI_MODEL` üzerinden değiştirilebilir. GPT-6.2 Sol, metin ve görsel girdilerini, Responses API ve yapılandırılmış çıktıları destekler. Kaynak: [GPT-6.2 Sol model dokümantasyonu](https://developers.openai.com/api/docs/models/gpt-6.2-sol) ve [model seçimi rehberi](https://developers.openai.com/api/docs/guides/model-selection).
- Görsel/PDF'den okuma hatasız OCR değildir. Okunamayan sayılar boş bırakılmalı ve her alan kaydetmeden önce kontrol edilmelidir.
- Ders bazlı netler tek başına hangi konu başlığında hata yapıldığını kanıtlamaz. Konu analizi için soru-konu bazlı işaretleme veya deneme soru dökümü gerekir.
- Uygulama verileri bu cihazda saklanır. Uygulamayı kaldırmadan veya telefonu değiştirmeden önce yedek al. Yedek kişisel çalışma kayıtlarını içerir.
- Konu frekansları geçmiş sınavların toplamıdır; gelecek YKS'nin kesin soru dağılımı değildir.

## Geliştirme ortamı

1. Node.js 22.13 veya üzeri LTS kur (SDK 58 gereksinimi).
2. Bu klasörde `npm install` çalıştır.
3. `npm run typecheck` ile TypeScript kontrolünü yap.
4. `npm run validate` ile katalog, deneme hesabı, günlük plan ve AI-plan güvenlik testlerini çalıştır.
5. `npx expo install --check` ile SDK paket eşleşmesini doğrula; ardından `npx expo-doctor` ve `npx expo start` çalıştır. Yerel geliştirme için `.env.example` dosyasını `.env` olarak kopyalayıp iki `EXPO_PUBLIC_` değişkenini doldurabilirsin.

Gerçek Android APK için EAS hesabı ve Android build ortamı gerekir. EAS bulut derlemesi yerel `.env` dosyanı otomatik olarak kullanmayabilir; `.env` dosyasını gizli tutmak için `eas.json` profillerini `preview` ve `production` ortamlarına bağladım. Önce Expo/EAS projesini oluşturup aşağıdaki iki herkese açık istemci yapılandırmasını ilgili EAS ortamlarına ekle:

```bash
npx eas-cli env:set --name EXPO_PUBLIC_SUPABASE_URL --value https://YOUR_PROJECT.supabase.co --environment preview --visibility plaintext
npx eas-cli env:set --name EXPO_PUBLIC_SUPABASE_ANON_KEY --value YOUR_SUPABASE_ANON_OR_PUBLISHABLE_KEY --environment preview --visibility plaintext
npx eas-cli env:set --name EXPO_PUBLIC_SUPABASE_URL --value https://YOUR_PROJECT.supabase.co --environment production --visibility plaintext
npx eas-cli env:set --name EXPO_PUBLIC_SUPABASE_ANON_KEY --value YOUR_SUPABASE_ANON_OR_PUBLISHABLE_KEY --environment production --visibility plaintext
```

Bu değişkenler mobil uygulama paketinde görünür olacağından yalnızca Supabase'in herkese açık anon/publishable anahtarını kullan. **OpenAI API anahtarını bu komutlara, `.env` dosyasına veya Android uygulamasına koyma; o anahtar yalnızca Supabase sunucu sırrı olmalı.** Sonra APK'yı oluştur:

```bash
npx eas-cli build --platform android --profile preview
```

`eas.json` içindeki `preview` profili dahili dağıtım için APK üretir. Store dağıtımı için production profili AAB üretir.

## AI sunucusunu kurma

AI anahtarı asla `.env` içine `EXPO_PUBLIC_` adıyla konmaz.

1. Supabase projesi oluştur ve Authentication ayarlarında Anonymous Sign-Ins özelliğini etkinleştir.
2. `.env.example` dosyasını `.env` olarak kopyala. `EXPO_PUBLIC_SUPABASE_URL` ve `EXPO_PUBLIC_SUPABASE_ANON_KEY` alanlarını kendi projenle doldur. Bunlar istemci yapılandırmasıdır; OpenAI anahtarı değildir.
3. Uygulamayı derle ve telefonda aç. Ayarlar > “AI kullanıcı kimliğimi göster” ile bu cihaz için oluşturulan anonim Supabase kullanıcı kimliğini al.
4. Supabase CLI ile giriş yapıp fonksiyonu yayınla:

```bash
npx supabase login
npx supabase link --project-ref YOUR_PROJECT_REF
npx supabase secrets set OPENAI_API_KEY=YOUR_OPENAI_API_KEY AI_COACH_OWNER_ID=YOUR_ANONYMOUS_USER_ID OPENAI_MODEL=gpt-6.2-sol
npx supabase functions deploy coach
```

5. Uygulamayı aynı Supabase bilgileriyle yeniden derle. AI koç ve fotoğraf/PDF okuma artık yalnızca sunucuda izin verdiğin kullanıcı kimliğiyle çalışır.

Edge Function `verify_jwt = true` ile çalışır. Mobil uygulama anonim Supabase oturumu açar; fonksiyon token'ı doğrular ve `AI_COACH_OWNER_ID` ile eşleşmeyen kullanıcıya izin vermez. OpenAI anahtarı yalnızca Supabase sunucu sırrı olarak saklanır.

## Gizlilik ve tek kullanıcı sınırı

- Ders programı, konu ilerlemesi, denemeler ve sohbet geçmişi varsayılan olarak bu Android cihazın uygulama alanında tutulur; uygulama bunları çok kullanıcılı bir çevrimiçi veritabanına eşitlemez.
- AI uç noktası Supabase anonim oturum kimliğini doğrular ve yalnızca `AI_COACH_OWNER_ID` ile eşleşen tek kimliğe izin verir. Başka bir oturum AI uç noktasını kullanamaz. APK dosyasını başkasına vermemelisin; yerel çalışma ekranları için ayrıca çok kullanıcılı hesap sistemi yoktur.
- `supabase/migrations/0001_initial_schema.sql` ileride çevrimiçi senkronizasyon eklenirse kullanılabilecek RLS kurallı veritabanı taslağıdır; bu sürümde günlük çalışma verisi Supabase tablolarına yazılmaz ve bu migrationı çalıştırmak zorunlu değildir. Deneme sonuç tablosu da sahip denemeye göre RLS ile korunur.
- AI özelliklerini kullandığında gönderdiğin mesaj ve gerekli çalışma özeti OpenAI API'ye gider. Deneme taramasında seçtiğin PDF/görsel de AI sağlayıcısına iletilir. `store: false` tek başına sıfır saklama anlamına gelmez: OpenAI'nin standart API kötüye kullanım denetimi kayıtları varsayılan olarak 30 güne kadar tutulabilir. API içeriği varsayılan olarak model eğitiminde kullanılmaz.
- Yerel JSON yedeği şifrelenmiş değildir. Yedeği panodan kopyaladıktan sonra güvenli bir yerde sakla; telefon ekran kilidini kullan. Uygulama verileri Android uygulama alanında tutulur, fakat bu sürüm cihaz içi uçtan uca şifreleme veya uygulama PIN kilidi sağlamaz.

## Dosya okuma akışı

Desteklenen dosyalar: PDF, JPG, PNG, WEBP. Uygulama seçilen dosyayı 7 MB ile sınırlar. Dosya, Supabase Edge Function'a gider ve oradan OpenAI Responses API'ye iletilir. OpenAI isteğinde `store: false` kullanılır; model dosyayı okuyup yalnızca deneme sayılarının yapılandırılmış çıktısını üretir. Bu ayar Responses yanıtlarının uygulama durumunda saklanmasını kapatır; OpenAI API kötüye kullanım denetimi kayıtlarının varsayılan olarak 30 güne kadar tutulmasını kapatmaz. API girdileri varsayılan olarak model eğitiminde kullanılmaz. AI koçuna gönderdiğin mesajlar, ilgili çalışma özeti ve tarama için seçtiğin dosya OpenAI hizmetine iletilir; dosya taraması bu akış olmadan yerel gerçekleşmez. Kaynak: [OpenAI API veri kontrolleri](https://developers.openai.com/api/docs/guides/your-data). AI yalnızca gördüğü doğru/yanlış/boş sayılarını çıkarmaya yönlendirilir; okunamayan alanlar `null` bırakılır. Uygulama bu verileri deneme kayıtlarına doğrudan yazmaz. Kullanıcı kontrol ekranında düzeltip kaydetmelidir.

## Test raporu

Kontrol edilen ve bu ortamda yapılamayan testlerin ayrıntısı için [`TEST_REPORT.md`](TEST_REPORT.md) dosyasına bak.

## Proje yapısı

```text
App.tsx                         Ana Android arayüzü ve ekran akışları
src/data/catalog.ts             Kaynak PDF'den konu kataloğu
src/lib/storage.ts              Yerel kayıt, veri normalizasyonu ve yedekleme
src/lib/planner.ts               Çevrimdışı günlük plan üretimi
src/lib/analytics.ts             Net hesabı ve veri doğrulama
src/lib/localCoach.ts            AI bağlantısı olmadan koç özeti
src/lib/ai.ts                    Supabase oturumu ve Edge Function çağrıları
supabase/functions/coach/        Tek kullanıcı kontrollü AI sohbeti ve dosya okuma
supabase/config.toml             Edge Function JWT doğrulaması
```

## Teknik not

Mobil tarafta tek bir JSON durum kaydı AsyncStorage'da saklanır. Katalog, ilerleme ve deneme sayısı kişisel kullanım düzeyinde küçük tutulur; bozuk JSON algılanırsa ham içerik ayrı bir kurtarma anahtarına kopyalanır ve uygulama veri kaybını önlemek için açılışı durdurur. Şema sürümü `2` olarak işaretlenmiştir. Bozuk JSON veya beklenen alanları taşımayan yapısal olarak bozuk kayıt algılanırsa uygulama açılışı durdurur, ham veriyi kurtarma anahtarına alır ve boş profili mevcut kaydın üzerine yazmaz. Yedek geri yüklemesinden önce mevcut veri ayrıca kontrol noktası olarak saklanır. Yeni sürümde veri modeli değişirse `normalizeState` içinde açık migration yazılmalıdır.

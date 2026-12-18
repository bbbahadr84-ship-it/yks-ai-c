# YKS AI COACH v0.3.1 · Test raporu

Tarih: 18 Aralık 2026

## Başarılı kontroller

- Konu kataloğu: 19 ders, 283 konu; ders kimlikleri benzersiz.
- Kaynak veri kontrolleri: TYT Paragraf tarihsel toplamı 226, TYT Problemler tarihsel toplamı 108.
- TypeScript sözdizim aktarımı: `App.tsx`, katalog, tüm istemci yardımcı modülleri ve Supabase Edge Function dosyası.
- Günlük plan: 3–8 görev, hedef dakikaya uygun süre, günlük paragraf, AYT Matematik/Geometri kapalıyken programa sızmama.
- AI planı: yalnızca açık katalog konu kimlikleri, yinelenen konu engeli, en az 15 dakika/görev ve toplam günlük süre sınırı.
- Plan yenileme: tamamlanan görevlerin korunması ve aynı gün tamamlanmış konunun yeniden planlanmaması.
- Deneme kaydı: doğru/yanlış/boş tam sayı, negatif değer ve ders soru sınırı kontrolleri; net hesabı.
- Veri kurtarma: bozuk JSON ve yapısal olarak bozuk kayıtların ham kopyasını saklama; yedek geri yüklemesinden önce kontrol noktası oluşturma.
- Deneme analizi: TYT ve AYT netlerini birbirine karıştırmama; ders netinden konu bazlı hata uydurmama.
- Supabase RLS taslağı: kişisel deneme sonuçlarının sahibi olan deneme kaydı üzerinden korunması.
- EAS profilleri: `preview` ve `production` için ayrı ortam değişkeni bağları.

Çalıştırılan komutlar:

```bash
node scripts/validate-project.mjs
node tests/logic-smoke.mjs
```

Her iki komut da başarılı sonuç verdi. Test dosyası TypeScript kaynaklarını sözdizimi aktarımından geçirir ve plan/deneme/yerel kayıt mantığını küçük otomatik senaryolarla doğrular. Bu işlem tam TypeScript tür kontrolü yerine geçmez.

## Bu ortamda yapılamayan kontroller

- Bağımlılık indirme işlemi zaman aşımına uğradığı için `npm install` tamamlanmadı.
- Bu nedenle `npm run typecheck`, `npx expo install --check`, `npx expo-doctor` çalıştırılamadı.
- Android emülatöründe veya gerçek telefonda kurulum/arayüz testi yapılamadı.
- EAS üzerinden Android APK derlemesi yapılmadı.
- Supabase ve OpenAI gerçek anahtarları olmadığı için canlı AI sohbeti, planlama ve dosya taraması uçtan uca denenmedi.

Bu paket kaynak kodudur; yüklenebilir APK değildir. Üretim öncesi bu eksik kontrollerin tamamlanması gerekir.

## Bilinen güvenlik sınırları

- Yerel kayıt ve JSON yedeği bu sürümde cihaz içinde şifrelenmez; uygulama PIN kilidi yoktur. Android ekran kilidini kullan ve yedek dosyanı koru.
- AI istekleri internet ve yapılandırılmış Supabase/OpenAI sunucusu gerektirir. OpenAI anahtarı yalnızca Supabase sunucu sırrı olmalı; mobil pakete, EAS `EXPO_PUBLIC_` değişkenlerine veya sohbet mesajlarına eklenmemelidir.
- AI dosya okuması hatasız OCR değildir. Çıkarılan sayılar kaydedilmeden önce kullanıcı tarafından doğrulanır.

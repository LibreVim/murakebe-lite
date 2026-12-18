# murakebe

[English](./README.md) · **Türkçe**

[![Son sürüm](https://img.shields.io/github/v/release/subhan-mammadli/murakebe?sort=semver&label=s%C3%BCr%C3%BCm)](https://github.com/subhan-mammadli/murakebe/releases/latest)
[![Lisans: GPL-3.0](https://img.shields.io/badge/lisans-GPL--3.0-blue)](./LICENSE)
[![Android 8+](https://img.shields.io/badge/Android-8.0%2B-3DDC84?logo=android&logoColor=white)](#android)

> Bakmak ile görmek arasında.

Sessiz, yerel-öncelikli bir video arama uygulaması. Ara, izle, çık. Akış yok, öneri yok,
yorum yok, otomatik oynatma yok.

**Site ve indirmeler: [subhan-mammadli.github.io/murakebe](https://subhan-mammadli.github.io/murakebe/)**

## İndirme

| Platform       | Dosya                                                                                                         | Notlar                                       |
| -------------- | ------------------------------------------------------------------------------------------------------------- | -------------------------------------------- |
| Android 8+     | [`murakebe.apk`](https://github.com/subhan-mammadli/murakebe/releases/latest/download/murakebe.apk)           | ~51 MB, arm64 ve x86_64, Play Store gerekmez |
| Linux x86_64   | [`Murakebe.AppImage`](https://github.com/subhan-mammadli/murakebe/releases/latest/download/Murakebe.AppImage) | ~189 MB, tek dosya, kurulum yok              |
| Linux (Debian) | [`Murakebe.deb`](https://github.com/subhan-mammadli/murakebe/releases/latest/download/Murakebe.deb)           | ~160 MB, `/opt/Murakebe` altına kurulur      |
| Windows x86_64 | [`Murakebe.exe`](https://github.com/subhan-mammadli/murakebe/releases/latest/download/Murakebe.exe)           | ~159 MB, taşınabilir, yönetici izni yok      |
| Windows 7 SP1–11 | [`MurakebeLite-win64.zip`](https://github.com/LibreVim/murakebe-lite/releases/latest/download/MurakebeLite-win64.zip) · [32-bit](https://github.com/LibreVim/murakebe-lite/releases/latest/download/MurakebeLite-win32.zip) | Lite beta, ~50 / 49 MB, .NET Framework 4.8 gerekir |

Bağlantıların hepsi her zaman en son sürümü verir. AppImage `chmod +x` sonrası çalışır;
içinde `yt-dlp` ve `ffmpeg` taşır, önce hiçbir şey kurmak gerekmez. Aynı araçlar Windows
sürümünde de var. macOS henüz yayımlanmadı; [apps/desktop](./apps/desktop) klasörüne bakın.

**Windows 7 / 8.1:** Electron 45 ve paketlenen araçlar Windows 10+ ister; ana uygulama
orada çalışmaz. [Murakebe Lite](./apps/lite/README.md) o sistemler için küçük C#/WinForms
istemcisidir: arama, reklamsız oynatma, YouTube tek dosya MP4 sunduğunda indirme, TR/EN.
Beta'dır ve Windows 7/8 çalışma zamanı geliştirici tarafından test edilmemiştir.

## Ekran görüntüleri

| Arama                                             | İzle                                                    |
| ------------------------------------------------- | ------------------------------------------------------- |
| ![Arama sonuçları](./docs/screenshots/search.png) | ![Sade / reklamlı seçimi](./docs/screenshots/watch.png) |
| **Kanal: videolar, Shorts ve gönderiler**         | **Ayarlar**                                             |
| ![Kanal sayfası](./docs/screenshots/channel.png)  | ![Ayarlar](./docs/screenshots/settings.png)             |

## Durum

Masaüstü v1 hazır: video ve kanal araması, video ve oynatma listeleriyle kanal sayfaları,
oynatma listesi sayfaları, izleme, elle kalite seçimiyle uyarlanabilir DASH oynatma, dil
seçimli altyazı parçaları, kalite seçimli ve canlı ilerlemeli MP4/MP3 indirmeleri, açık/koyu
temalar ve klavyeyle rahat kullanılan bir arayüz. Uzun listeler sonsuz kaydırma yerine
**Daha fazla yükle** düğmesiyle büyür: arama sonuçları, kanal araması ve kanalın video
sekmesi. Android uygulaması aynı React arayüzünü Capacitor içinde çalıştırır ve cihazda
NewPipeExtractor ile kendi çıkarma sunucusunu barındırır; yani bilgisayar gerektirmez.

Web istemcisi iki dilli (İngilizce ve Türkçe) ve dil, tema, varsayılan oynatma kalitesi ile
çıkarma araçları için bir ayarlar sayfası sunar. Yerel izleme geçmişi (otomatik devamla),
paylaşım ve yapıştırılan YouTube/Shorts, TikTok ve Instagram bağlantılarını açma hazır.
Kanal sayfalarında videoların yanında **Shorts** ve topluluk **Gönderileri** sekmeleri var;
arama ise yalnızca video olarak kalır. Her video açılışında sade / reklamlı seçimi sorulur;
aşağıya bakın.

## Bağlantıların açılması

Android uygulaması `youtube.com`, `youtu.be`, `tiktok.com` (`vm.` ve `vt.` kısa bağlantıları
dahil) ve `instagram.com` bağlantılarını üstlenir; böylece dokunulan bir bağlantı tarayıcı
yerine doğrudan murakebe'de açılabilir. Android bu alan adları için yüklü YouTube uygulamasını
veya varsayılan tarayıcıyı yine de tercih edebilir; ayarlar sayfasındaki **Bağlantı
ayarları** düğmesi, murakebe'nin bu bağlantıları işlemesine izin verilen sistemin "Varsayılan
olarak aç" ekranını açar. Herhangi bir uygulamadan **Paylaş → murakebe** ile bağlantı
paylaşmak da çalışır ve yapılandırma gerektirmez.

Masaüstünde web uygulaması aynı bağlantıları sorgu dizesiyle kabul eder; kısayollar ve
başlatıcılar için pratiktir: `http://127.0.0.1:5173/?url=https://youtu.be/…`. Arama kutusuna
yapıştırılan bağlantı her iki platformda da her zaman çalışır.

## Oynatma seçimi

Her video oynamadan önce **Sade izle / Reklamlı izle** diye sorar ve verilen yanıt asla
hatırlanmaz. Sade oynatma murakebe'nin kendi oynatıcısını kullanır ve reklam içermez. Reklamlı
oynatma YouTube'un kendi oynatıcısını gömer ve murakebe'nin kalite, altyazı ve indirme
denetimlerini gizler; gömme oynatılamazsa uygulama sade oynatmaya geçer ve bunu bildirir.

Sade seçeneği, içerik üreticisinin hakkına girme riski taşıyabileceğini belirtir. "Neden?"
sayfası (`/why-clean`) teknik, hukuki ve vicdani dengeyi sade bir dille anlatır. Hiçbir fetva
veya dini hüküm yayımlamaz; bir âlimin metni ancak izin ve atıfla eklenmelidir.

## Video başlamazsa

YouTube bazen çıkarma isteğine **"Bot olmadığınızı doğrulamak için giriş yapın"** yanıtı
verir. Bu bozuk bir bağlantı değildir: YouTube birçok VPN, proxy ve veri merkezi adresini
şüpheli sayar. Üst veriler yine de herkese açık izleme sayfasından yüklenir ve oynatıcı VPN
veya proxy'yi kapatıp yeniden denemenizi isteyen özel bir mesaj gösterir. Ev bağlantıları
normal oynar. `yt-dlp` çerezleri paketlenmediği için murakebe hiçbir zaman YouTube hesabı
gerektirmez.

## İndirmeler ve araçlar

İndirmeler masaüstünde `yt-dlp` ile üretilir: seçilen yükseklikte (1080p'ye kadar) MP4 ve
128, 192, 256 veya 320 kbps MP3. Tarayıcı dosyayı canlı ilerlemeyle akıtır ve iptal
edebilir. MP3 için `ffmpeg` gerekir; onsuz MP4 yolu tek bir aşamalı akışla çalışmaya devam
eder. Ayarlar, güncel `yt-dlp` ve `ffmpeg` durumunu gösterir ve elle güncelleme sunar.

`yt-dlp`, YouTube'daki değişiklikler çıkarmayı bozduğu için açılıştan 20 saniye sonra ve
ardından günlük olarak kendini günceller. Bunu kapatmak için `MURAKABE_AUTO_UPDATE=off`
ayarlayın.

## TikTok ve Instagram

Yapıştırılan tek gönderilik TikTok veya Instagram bağlantısı, akış yerine aynı sakin
oynatıcıda açılır. Masaüstünde `yt-dlp` gönderiyi çözer ve murakebe medyayı Range desteğiyle
vekil eder; sayfa özgün bağlantıyı paylaşabilir ve her video gibi MP4 veya MP3 indirebilir.
Android'de uygulama herkese açık gönderi sayfasını (TikTok'un sunucuda işlenmiş verisi ve
Instagram'ın başlıklı gömme verisi) okur ve doğrudan MP4'ü aynı Range vekili üzerinden sunar;
platformun akışı ve arayüzü oynatıcının dışında kalır. Kısa paylaşım bağlantıları önce
genişletilir.

Yalnızca tek gönderiler kabul edilir; profiller, akışlar ve hikâyeler arama olarak kalır.
Herkese açık gönderiler en iyi çalışır. Özel veya giriş gerektiren gönderiler açık bir
mesajla başarısız olur ve Instagram herkese açık reels konusunda tutarsızdır. Cihazda
çıkarma başarısız olursa Android, bağlantının yine de açılması için platformun resmi tek
gönderi gömme oynatıcısına düşer.

## Diller

Dizeler `apps/web/src/i18n/locales` altında yaşar. İngilizce kaynak doğrudur; diğer her
yerel ayar ona göre tiplenir, yani eksik bir anahtar `pnpm typecheck`i düşürür. Dil eklemek
iki adımdır:

1. `locales/en.ts` dosyasını kopyalayın, değerleri çevirin ve `satisfies Translation` ile
   bitirin.
2. `apps/web/src/i18n/registry.ts` dosyasına (etiket, `dir`, yazı tipi) ve
   `packages/shared/src/index.ts` içindeki `LANGUAGE_CODES` listesine ekleyin; böylece
   sunucu YouTube üst verilerini o dilde getirebilsin.

Kayıt `dir` ve bir yazı tipi belirteci taşır; böylece sağdan sola bir dil düzen koduna
dokunmadan eklenebilir.

## Gereksinimler

Yalnızca kaynaktan derlemek için. Yayımlanan masaüstü sürümleri `yt-dlp` ve `ffmpeg`
içerir; APK ise cihaz içi çıkarıcıyı ve FFmpeg kütüphanelerini taşır.

- Node.js 22+
- pnpm 12+
- `yt-dlp` PATH üzerinde (masaüstü akış çözümleme ve indirmeler)
- `ffmpeg` (masaüstü birleştirme ve MP3 dönüştürme; onsuz MP4 tek akışa düşer)
- JDK 21 + Android SDK 37 (yalnızca Android derlemeleri)

## Masaüstü uygulaması

`apps/desktop`, aynı Fastify sunucusu ve React arayüzü etrafındaki ince bir Electron
kabuğudur. Özel bir yerel döngü portunu dinler, `/api/health` yanıtını bekler ve uygulamayı
tarayıcı sekmesi yerine gerçek bir pencerede gösterir. Pencere kapanınca sunucu da durur.

```sh
pnpm --filter murakebe-desktop tools     # Linux için yt-dlp ve ffmpeg'i vendor/ içine indirir
pnpm --filter murakebe-desktop tools:win # Windows ikililerini vendor/win32/ içine indirir
pnpm --filter murakebe-desktop runtime   # sunucuyu paketler, web derlemesini kopyalar
pnpm --filter murakebe-desktop start     # paketlemeden çalıştırır
pnpm --filter murakebe-desktop dist:linux # AppImage + .deb: apps/desktop/release/
pnpm --filter murakebe-desktop dist:win   # taşınabilir .exe
```

`yt-dlp` kendini güncellediği için paketteki kopya salt-okunur AppImage'den çalıştırılmaz;
ilk açılışta yazılabilir kullanıcı verisi klasörüne kopyalanır.

## Geliştirme

```sh
pnpm install
pnpm dev
```

- Web: http://127.0.0.1:5173
- API: http://127.0.0.1:8787

## Android

```sh
pnpm --filter @murakebe/web build
cd apps/android
pnpm exec cap sync android
cd android
./gradlew assembleDebug
```

Debug APK'sı `apps/android/android/app/build/outputs/apk/debug/app-debug.apk` konumuna
yazılır.

İndirmeler cihazda da çalışır: NewPipeExtractor akışları verir, OkHttp indirir ve FFmpegKit
(`libmp3lame` içeren `audio` paketi) videoyu sesle birleştirir veya MP3'e dönüştürür.
Tamamlanan dosyalar Android 10+ üzerinde `Downloads/Murakebe` klasörüne düşer; eski sürümler
uygulamanın harici İndirilenler klasörünü kullanır. FFmpeg kütüphaneleri paketlendiği için
APK daha büyüktür (yaklaşık 51 MB).

Sürüm derlemesi için Gradle'ı ortam değişkenleriyle bir keystore'a yönlendirin:

```sh
export MURAKABE_KEYSTORE=/absolute/path/to/murakebe.jks
export MURAKABE_KEYSTORE_PASSWORD=...
export MURAKABE_KEY_ALIAS=...
export MURAKABE_KEY_PASSWORD=...
cd apps/android/android && ./gradlew assembleRelease
```

Bu değişkenler olmadan sürüm APK'sı kurulabilir kalması için debug anahtarıyla imzalanır.
GitHub Actions iş akışı [`docs/ci/android.yml`](./docs/ci/android.yml) konumunda hazır;
her `v*` etiketinde APK'yı derleyip eklemek için `.github/workflows/android.yml` olarak
kopyalayın. Bu dosyayı oluşturmak `workflow` yetkisi olan bir jeton gerektirir
(`gh auth refresh -s workflow`). CI derlemelerini imzalamak için dört değeri depo sırları
olarak ekleyin (`MURAKABE_KEYSTORE_BASE64`, `MURAKABE_KEYSTORE_PASSWORD`, `MURAKABE_KEY_ALIAS`,
`MURAKABE_KEY_PASSWORD`).

## Gizlilik

murakebe'de hesap yok, akış yok ve kim olduğunuzu bilen bir sunucu yok. Aramalar, videolar,
kanallar, indirmeler ve izleme geçmişi yalnızca cihazda saklanır.

Tek istisna anonim kullanım sayacıdır: **günde bir istek**; rastgele kurulum kimliği,
platform, sürüm ve dil gönderilir. Ülke Cloudflare'in kenarında çözülür ve iki harfli kod
olarak saklanır; IP adresi hiçbir zaman okunmaz, saklanmaz veya günlüğe yazılmaz, kurulum
kimliği veritabanına ulaşmadan özetlenir. Sayaç varsayılan olarak açıktır ve Ayarlar →
Gizlilik bölümünde, gönderilen verinin canlı önizlemesinin yanında kapatılabilir. Ham
satırlar 90 gün sonra silinir.

Tam metin, isteğin tam gövdesiyle birlikte [PRIVACY.md](./PRIVACY.md) dosyasında; worker
kaynağı [`apps/telemetry`](./apps/telemetry) altında ve uç nokta derleme sırasında
`VITE_TELEMETRY_ENDPOINT` ile değiştirilebilir.

## Lisans

GPL-3.0. Bkz. [LICENSE](./LICENSE).

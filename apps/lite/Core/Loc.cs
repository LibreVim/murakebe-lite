using System.Collections.Generic;

namespace Murakebe.Lite.Core
{
    /// <summary>Small in-app EN/TR dictionary; no resx or satellite assemblies to ship.</summary>
    public static class Loc
    {
        public const string English = "en";
        public const string Turkish = "tr";

        public static string Language { get; private set; } = English;
        public static bool IsTurkish => Language == Turkish;

        public static void SetLanguage(string language)
        {
            Language = language == Turkish ? Turkish : English;
        }

        public static string T(string key)
        {
            var table = IsTurkish ? Tr : En;
            return table.TryGetValue(key, out var value) ? value : key;
        }

        public static string Format(string key, params object[] args)
        {
            return string.Format(T(key), args);
        }

        private static readonly Dictionary<string, string> En = new Dictionary<string, string>
        {
            ["appTitle"] = "Murakebe Lite",
            ["slogan"] = "Between looking and seeing.",
            ["searchPlaceholder"] = "Search videos or paste a YouTube link",
            ["search"] = "Search",
            ["history"] = "History",
            ["settings"] = "Settings",
            ["language"] = "Language",
            ["languageButton"] = "EN",
            ["languageButtonTip"] = "Switch language",
            ["searchEmpty"] = "Search YouTube without a feed. No recommendations, comments, or autoplay.",
            ["searching"] = "Searching...",
            ["noResults"] = "No results found.",
            ["searchFailed"] = "Search is unavailable right now. Check your connection and try again.",
            ["resultsCount"] = "{0} results",
            ["columnTitle"] = "Title",
            ["columnChannel"] = "Channel",
            ["columnDuration"] = "Duration",
            ["back"] = "Back",
            ["loadingVideo"] = "Loading video...",
            ["download"] = "Download {0}",
            ["downloadCancel"] = "Cancel",
            ["downloading"] = "Downloading... {0}%",
            ["downloadDone"] = "Saved: {0}",
            ["downloadUnavailable"] = "This video uses separate video and audio tracks, so it cannot be saved as one file.",
            ["downloadCancelled"] = "Download cancelled.",
            ["downloadFailed"] = "Download failed.",
            ["chooseFolder"] = "Choose download folder",
            ["retry"] = "Retry",
            ["openOnYouTube"] = "Open on YouTube",
            ["openOnYouTubeNote"] = "Opens in your default browser, where YouTube may show ads.",
            ["stopped"] = "Stopped.",
            ["finished"] = "Finished.",
            ["playAgain"] = "Play again",
            ["errorUnavailable"] = "This video is not available.",
            ["errorPurchase"] = "This video requires a purchase or membership.",
            ["errorUnplayable"] = "This video cannot be played here (age, region, or members-only).",
            ["errorBlocked"] = "YouTube blocked clean playback on this network. Retry, or open the video on YouTube.",
            ["errorNetwork"] = "Could not reach YouTube. Check your connection and try again.",
            ["errorNoStream"] = "No playable MP4 stream was found for this video.",
            ["errorGeneric"] = "Something went wrong. Try again.",
            ["playerInitFailed"] = "The video engine could not start. Reinstall Murakebe Lite (libvlc is missing).",
            ["historyTitle"] = "Watch history",
            ["historyEmpty"] = "No watch history yet.",
            ["historyColumnVideo"] = "Video",
            ["historyColumnChannel"] = "Channel",
            ["historyColumnWatched"] = "Watched",
            ["historyColumnProgress"] = "Progress",
            ["historyResume"] = "Resume",
            ["historyRemove"] = "Remove",
            ["historyClear"] = "Clear all",
            ["historyClearConfirm"] = "Clear all watch history?",
            ["historyCleared"] = "Watch history cleared.",
            ["close"] = "Close",
            ["settingsTitle"] = "Settings",
            ["settingsLanguage"] = "Interface language",
            ["settingsTelemetry"] = "Anonymous daily install count",
            ["settingsTelemetryNote"] = "Sends once a day: a random install id, platform, version and language. Never searches, video ids or watch history.",
            ["settingsClearHistory"] = "Clear watch history",
            ["settingsVersion"] = "Version 0.1.0 beta - .NET Framework 4.8 - Windows 7 SP1 and newer",
            ["settingsPrivacy"] = "Privacy policy",
            ["save"] = "Save",
            ["cancel"] = "Cancel",
            ["safeLinkNote"] = "Clean playback. If extraction fails, open on YouTube in your browser.",
            ["viewsSuffix"] = "views",
            ["noDuration"] = "--:--",
            ["buffering"] = "Buffering...",
            ["playSelected"] = "Watch selected",
            ["resultsHint"] = "Double-click a result, or select it and press Watch selected. No autoplay.",
            ["footerTagline"] = "Local-first  ·  No feed  ·  No noise",
            ["footerVersion"] = "Lite {0} beta",
            ["languageEnglish"] = "English",
            ["languageTurkish"] = "Türkçe",
            ["privacyOpenFailed"] = "Could not open the browser.",
            ["openFailed"] = "Could not open the browser.",
            ["settingsHint"] = "Changes are saved immediately and live only on this computer.",
            ["watchBack"] = "Back",
            ["historyHint"] = "Select an entry and choose Resume, or double-click it.",
        };

        private static readonly Dictionary<string, string> Tr = new Dictionary<string, string>
        {
            ["appTitle"] = "Murakebe Lite",
            ["slogan"] = "Bakmak ile görmek arasında.",
            ["searchPlaceholder"] = "Video ara veya YouTube bağlantısı yapıştır",
            ["search"] = "Ara",
            ["history"] = "Geçmiş",
            ["settings"] = "Ayarlar",
            ["language"] = "Dil",
            ["languageButton"] = "TR",
            ["languageButtonTip"] = "Dili değiştir",
            ["searchEmpty"] = "Akış olmadan YouTube'da ara. Öneri, yorum veya otomatik oynatma yok.",
            ["searching"] = "Aranıyor...",
            ["noResults"] = "Sonuç bulunamadı.",
            ["searchFailed"] = "Arama şu an kullanılamıyor. Bağlantını kontrol edip tekrar dene.",
            ["resultsCount"] = "{0} sonuç",
            ["columnTitle"] = "Başlık",
            ["columnChannel"] = "Kanal",
            ["columnDuration"] = "Süre",
            ["back"] = "Geri",
            ["loadingVideo"] = "Video yükleniyor...",
            ["download"] = "İndir {0}",
            ["downloadCancel"] = "İptal",
            ["downloading"] = "İndiriliyor... %{0}",
            ["downloadDone"] = "Kaydedildi: {0}",
            ["downloadUnavailable"] = "Bu video ayrı görüntü ve ses parçaları kullanıyor; tek dosya olarak kaydedilemiyor.",
            ["downloadCancelled"] = "İndirme iptal edildi.",
            ["downloadFailed"] = "İndirme başarısız.",
            ["chooseFolder"] = "İndirme klasörünü seç",
            ["retry"] = "Tekrar dene",
            ["openOnYouTube"] = "YouTube'da aç",
            ["openOnYouTubeNote"] = "Varsayılan tarayıcıda açılır; YouTube reklam gösterebilir.",
            ["stopped"] = "Durduruldu.",
            ["finished"] = "Bitti.",
            ["playAgain"] = "Tekrar oynat",
            ["errorUnavailable"] = "Bu video kullanılamıyor.",
            ["errorPurchase"] = "Bu video satın alma veya üyelik gerektiriyor.",
            ["errorUnplayable"] = "Bu video burada oynatılamıyor (yaş, bölge veya üyelik kısıtı).",
            ["errorBlocked"] = "YouTube bu ağda sade oynatmayı engelledi. Tekrar dene veya videoyu YouTube'da aç.",
            ["errorNetwork"] = "YouTube'a ulaşılamadı. Bağlantını kontrol edip tekrar dene.",
            ["errorNoStream"] = "Bu video için oynatılabilir bir MP4 akışı bulunamadı.",
            ["errorGeneric"] = "Bir sorun oluştu. Tekrar dene.",
            ["playerInitFailed"] = "Video motoru başlatılamadı. Murakebe Lite'ı yeniden kurun (libvlc eksik).",
            ["historyTitle"] = "İzleme geçmişi",
            ["historyEmpty"] = "Henüz izleme geçmişi yok.",
            ["historyColumnVideo"] = "Video",
            ["historyColumnChannel"] = "Kanal",
            ["historyColumnWatched"] = "İzlendi",
            ["historyColumnProgress"] = "İlerleme",
            ["historyResume"] = "Devam et",
            ["historyRemove"] = "Kaldır",
            ["historyClear"] = "Tümünü sil",
            ["historyClearConfirm"] = "Tüm izleme geçmişi silinsin mi?",
            ["historyCleared"] = "İzleme geçmişi silindi.",
            ["close"] = "Kapat",
            ["settingsTitle"] = "Ayarlar",
            ["settingsLanguage"] = "Arayüz dili",
            ["settingsTelemetry"] = "Günlük anonim kurulum sayımı",
            ["settingsTelemetryNote"] = "Günde bir kez gönderilir: rastgele kurulum kimliği, platform, sürüm ve dil. Arama, video kimliği veya izleme geçmişi asla gönderilmez.",
            ["settingsClearHistory"] = "İzleme geçmişini temizle",
            ["settingsVersion"] = "Sürüm 0.1.0 beta - .NET Framework 4.8 - Windows 7 SP1 ve sonrası",
            ["settingsPrivacy"] = "Gizlilik politikası",
            ["save"] = "Kaydet",
            ["cancel"] = "İptal",
            ["safeLinkNote"] = "Sade oynatma. Çıkarım başarısız olursa videoyu tarayıcıda YouTube'da aç.",
            ["viewsSuffix"] = "görüntülenme",
            ["noDuration"] = "--:--",
            ["buffering"] = "Tamponlanıyor...",
            ["playSelected"] = "Seçileni izle",
            ["resultsHint"] = "Bir sonuca çift tıkla ya da seçip Seçileni izle'ye bas. Otomatik oynatma yok.",
            ["footerTagline"] = "Yerel öncelikli  ·  Akış yok  ·  Gürültü yok",
            ["footerVersion"] = "Lite {0} beta",
            ["languageEnglish"] = "English",
            ["languageTurkish"] = "Türkçe",
            ["privacyOpenFailed"] = "Tarayıcı açılamadı.",
            ["openFailed"] = "Tarayıcı açılamadı.",
            ["settingsHint"] = "Değişiklikler hemen kaydedilir ve yalnızca bu bilgisayarda kalır.",
            ["watchBack"] = "Geri",
            ["historyHint"] = "Bir kaydı seçip Devam et'e bas ya da çift tıkla.",
        };
    }
}

# Ortak Roman — Ürün ve Geliştirme Yol Haritası

Bu belge ürün kararlarının ve uygulama sırasının tek referansıdır. Tamamlandı olarak işaretlenen işler kod, veritabanı ve uygun testlerle doğrulanmadan tamamlanmış sayılmaz.

## Kesinleşen ürün kararları
- Tek kitap altında birden fazla hikâye bulunur.
- Her yazar kendi hikâyesini oluşturabilir.
- Bir hikâyeye davet edilen yazar aynı hikâyeye başka yazarları da davet edebilir.
- Davet yalnızca ilgili hikâyeye yazar üyeliği verir; global yönetici yetkisi vermez.
- Her hikâye bölümlere ayrılır; hikâye üyeleri bölüm oluşturup düzenleyebilir, hikâye sahibi silebilir.
- Okuma ilerlemesi kullanıcı ve hikâye bazında tutulur.
- Okuma deneyimi sayfalı veya kesintisiz kaydırmalı olacak.
- Tasarım klasik kitap estetiği ile modern, sade yönetim arayüzünü birleştirir.

## Aşama 0 — Temel altyapı
- [x] GitHub Pages ve Supabase bağlantısı
- [x] E-posta OTP oturumu
- [x] İlk sahip hesabı ve rol tabanlı erişim
- [x] Eski global yazma kilidi akışının istemci erişimini kapatma
- [x] GitHub Actions üretim derlemesi

## Aşama 1 — Hikâye ve bölüm mimarisi
- [x] Hikâye oluştururken yazım biçimi seçimi için veri alanları (ortak / paralel / kelime zinciri)
- [x] Paralel yazım için bir veya iki tema ve görünürlük politikası ayarları
- [x] Kelime zinciri için tur kelimesi ve süre ayarları
- [ ] Paralel yazımda her katılımcıya özel gizli hikâye alanı ve teslim/açıklama akışı
- [ ] Kelime zincirinde sunucu kontrollü sıra, tur kilidi, kelime sayısı doğrulaması ve canlı görünüm
- [x] Kitap, hikâye, bölüm ve hikâye üyeliği tabloları
- [x] Hikâye kapsamlı davet token'ları ve davet redeem RPC'si
- [x] Üye yazarların kendi hikâyelerini oluşturması
- [x] Hikâye üyelerinin davet oluşturabilmesi
- [x] Hikâye üyelerinin bölüm oluşturup düzenleyebilmesi
- [x] Bölüm silme yetkisinin hikâye sahibine sınırlandırılması
- [x] Eski `story_entries` verisini arşiv hikâyesine taşıma migration'ı
- [x] Eski kitap-geneli yazma tabloları ve RPC'lerini istemciden kapatma
- [x] Bölüm sürüm geçmişi
- [x] Kullanıcı/hikâye bazlı okuma ilerlemesi tablosu ve son bölümün hatırlanması
- [x] RLS helper fonksiyonlarını API'ye açık `public` şemasından `private` şemasına taşıma
- [ ] İki ayrı kullanıcı hesabıyla davet, erişim izolasyonu ve ortak düzenleme uçtan uca testi
- [ ] Hikâye başlığı/açıklaması/durumu düzenleme ve sıralama arayüzü
- [ ] Bölüm sıralama ve yeniden adlandırma akışını kullanıcı testiyle doğrulama

## Aşama 2 — Okuma deneyimi
- [ ] Kitap kapağı, başlık sayfası ve içindekiler
- [ ] Hikâye ve bölüm gezintisi; önceki/sonraki bölüm
- [x] Sayfalı okuma modu (gerçek DOM ölçümüne göre sayfa kırılımı)
- [x] Kesintisiz kaydırma modu
- [x] Son okunan bölüm, sayfa, düzen ve kaydırma konumunu otomatik kaydetme
- [ ] Yer imleri ve kaldığın yerden devam et
- [ ] Yazı tipi/boyutu, satır aralığı ve sepya/açık/koyu temaları
- [ ] Mobil ve masaüstünde erişilebilir okuma deneyimi

## Aşama 3 — Metin etkileşimleri
- [ ] Metin aralığına bağlı kişisel alt çizme/vurgulama
- [ ] Kişisel vurguların yalnızca ilgili okuyucuya özel tutulması
- [ ] Ortak öne çıkan cümleler
- [ ] Paragraf/cümle bazlı yorumlar ve yanıtlar
- [ ] Yorum moderasyonu ve raporlama
- [ ] Metin değiştiğinde vurguların korunması için kalıcı anchor stratejisi

## Aşama 4 — Yönetici ve yazar paneli
- [ ] Kitap kimliği, kapak ve okuma görünümü ayarları
- [ ] Hikâye/bölüm sıralama ve yayın akışı
- [ ] Hikâye üyeleri ve davet bağlantısı yönetimi/iptali
- [ ] Katkı geçmişi ve sürüm karşılaştırma
- [ ] Yorum ve topluluk moderasyonu
- [ ] Kitap, hikâye ve bölüm bazında genel bakış

## Aşama 5 — Katkı ve okuma istatistikleri
- [ ] Yazar bazında yazılan/düzenlenen kelime istatistikleri
- [ ] Hikâye/bölüm bazında katkı dağılımı
- [ ] Okuma ilerlemesi ve toplu okuma istatistikleri
- [ ] Yorum, yer imi ve ortak vurgulama etkileşimleri
- [ ] Ham kelime sayısından ibaret olmayan adil katkı ölçümü

## Teknik ilkeler ve kabul kriterleri
1. Önce GitHub ana dalı ve canlı Supabase şeması kontrol edilir; aynı iş tekrar edilmez.
2. Her veritabanı değişikliği migration dosyasıyla sürümlenir.
3. Her tabloda RLS ve en az ayrıcalık ilkesi uygulanır.
4. Kullanıcı bir hikâyenin üyesi değilse o hikâyenin içeriğini göremez.
5. Davet redeem işlemi global erişim veya yönetici rolü vermez.
6. Yayın öncesi production build ve uygun akış testleri yapılır.
7. GitHub Actions başarılı olmadan canlıya alındığı söylenmez.

## Şu anki öncelik
1. Canlı Pages dağıtımını doğrula.
2. Ana yönetici hesabıyla ilk hikâyeyi oluşturup bölüm ekle.
3. İkinci test hesabını hikâye davetiyle dahil et.
4. İkinci hesabın yalnızca davet edildiği hikâyeyi gördüğünü; bölüm yazıp kaydedebildiğini; davet oluşturabildiğini doğrula.
5. Sonra okuma ekranı ve kitap içindekiler deneyimini geliştir.


## Yeni ürün geliştirmeleri
- [x] Hikâye sahibine hikâyeyi ve bağlı kayıtları güvenli biçimde silme
- [x] Defter veya geniş Word benzeri alan seçilebilen odaklı yazma ekranı
- [x] Yazar profili, düzenlenebilir görünen ad ve biyografi
- [x] Hikâye, katılım, bölüm, davet ve bölüm düzenleme istatistikleri
- [ ] Gerçek paragraf/metin bloğu bazlı yazarlık ve kelime katkısı
- [ ] Cümle vurguları ve yazarın cümlelerinin kaç kez vurgulandığı
- [ ] Profil görseli yükleme ve diğer yazarların profil sayfalarına geçiş


## Aşama 6 — Paragraf bazlı yazarlık ve katkı
- [x] Bölüm metnini paragraf bloklarına ayıran veri modeli
- [x] Yeni paragrafın ilk yazarını ve son düzenleyeni ayrı kaydetme
- [x] Eski bölüm metinlerini yazarı bilinmeyen arşiv blokları olarak koruma
- [x] Paragraf katkı sayısı ve ilk yazar bazlı kelime istatistiklerini profil sayfasında gösterme
- [ ] Paragraf silme/geri alma geçmişini görünür kılma
- [ ] Eşzamanlı düzenlemede çakışma kontrolü


## Aşama 7 — Kitap deneyimi, sosyal ağ ve canlı yazım
- [x] Yazar profillerinin giriş yapmış topluluğa açılması
- [x] Yazar arama/keşfet ekranı ve takip/takipçi ilişkisi
- [x] Davet istatistiğinin gerçek katılım üzerinden hesaplanması
- [x] Bölüm için tek aktif yazar kilidi ve gerçek zamanlı yazma durumu
- [x] Bölüm, hikâye ve kitap kelime sınırlarının sunucu tarafında denetlenmesi
- [ ] Kitap okuyucu görünümü ve sayfalı/kesintisiz okuma tercihi
- [ ] Profil fotoğrafı yükleme, bildirimler ve takip akışı
- [ ] Gerçek iki hesapla eşzamanlı yazım ve kilit devri testi
- [ ] Mobil erişilebilirlik, hareket azaltma tercihi ve uçtan uca görsel test


## Aşama 8 — Word benzeri yazma ve kitap sayfalama
- [x] Bölüm açıldığında tam ekran, dikkat dağıtmayan yazma stüdyosuna geçiş
- [x] Tek belge yüzeyi üzerinde akışkan paragraf alanı
- [x] Defter ve geniş Word sayfası ölçüleri
- [x] Yazı tipi, punto ve satır aralığı tercihleri
- [x] Ctrl/Cmd + S ile kaydetme
- [x] Odak alanında yatay taşmayı engelleyen esnek genişlik ve metin kırma kuralları
- [x] Tek sayfa, açık kitap ve kaydırmalı okuma düzeni
- [x] Açık kitap görünümünde CSS 3D sayfa çevirme animasyonu
- [x] Uzun kitaplar için ölçüme dayalı gerçek içerik taşması ve otomatik sayfa kırılımı
- [ ] Word (.docx) içe/dışa aktarma
- [ ] Gerçek zamanlı ortak imleçler ve yazım çakışması testi


## Aşama 9 — Yazma stüdyosu görsel kararlılığı
- [x] Tam ekran odak modunda belge sayfasının yatay merkezlenmesi
- [x] Tarayıcı kaydırmasının odak modu açıkken kilitlenmesi
- [x] Kaydırmanın belge yüzeyinin içinde kalması
- [x] Defter, Word ve kitap sayfası genişlik seçenekleri
- [x] Kitap okuyucu için merkezi cilt/gutter ve iki sayfa dengesi
- [x] Düşük yükseklikli ekran ve mobil düzen düzeltmeleri
- [ ] Farklı çözünürlüklerde gerçek tarayıcı görsel testi (tarayıcı testi bekliyor)

## Aşama 10 — Ortak cümle vurguları
- [x] Yazarın seçtiği cümleyi paragraf içinde altını çizerek vurgulaması
- [x] Cümle vurgularının tüm hikâye üyelerine görünmesi
- [x] Yazar bazında vurgulama sayısının profil istatistiğine eklenmesi
- [x] Metin değiştiğinde artık eşleşmeyen vurguların temizlenmesi
- [ ] Farklı kullanıcılarla gerçek hesaplar üzerinden vurgu ve eşzamanlı yazma testi (ikinci test hesabı gerekli)

## Aşama 11 — Okuyucu gezinme ve mobil uyum
- [x] Dar ekranlarda açık kitap tercihinin otomatik tek sayfa düzenine dönüşmesi
- [x] Tek/çift sayfa modlarında sol ve sağ ok tuşlarıyla gezinme
- [x] Yazı alanları odaktayken okuma kısayollarının klavye girişine müdahale etmemesi
- [x] Hızlı art arda tıklamalarda sayfa geçişinin kilitlenmesi
- [x] Hareketi azaltma tercihi etkinse sayfanın animasyon beklemeden değişmesi
- [ ] Masaüstü, tablet ve mobil gerçek tarayıcı testi


## Aşama 12 — Okuma konumu ve taslak güvenliği
- [x] Sayfa ölçümünü gerçek kitap metni stilleri ve görünür sayfa yüksekliği üzerinden yapmak
- [x] Ekran boyutu ve font yüklenmesi değiştiğinde sayfaları yeniden ölçmek
- [x] Bölüm/sayfa/okuma düzeni/kaydırma konumunu kullanıcı bazında saklamak
- [x] Cihaz içi ve kullanıcıya özel sunucu taslağı otomatik kaydı
- [x] Daha yeni taslak bulunduğunda kullanıcı onayıyla geri yükleme
- [x] Ana bölüm kaydedildiğinde geçici taslağı temizlemek
- [ ] Gerçek tarayıcıda masaüstü/tablet/mobil taşma ve sayfa sınırı görsel testi
- [ ] İki farklı hesapla davet, kilit devri ve ortak cümle vurgusu testi

## Aşama 13 — Katkı başına kelime ve yazma sırası

- [ ] Her yayımlanan yeni yazar katkısı en az 100 kelime olmalı; bu kontrol istemcide ve sunucuda uygulanmalı.
- [ ] Kişisel taslak kaydı minimum kelime şartından muaf olmalı.
- [ ] Bir yazar aynı yazma oturumunda varsayılan olarak en fazla 3 katkı yayımlayabilmeli.
- [ ] Yazar, hakkı bitmeden istediği an sırasını bırakabilmeli.
- [ ] Katkı yayımlandıktan sonra yazar isterse yazma kilidini koruyup yeni katkıya devam edebilmeli.
- [ ] Son katkı hakkı kullanıldığında kilit otomatik bırakılmalı ve sıradaki yazar yazabilmeli.
- [ ] Katkı sayısı ve sıra durumu yazma ekranında görünmeli.
- [ ] Hikâye sahibi, hikâye ayarlarından art arda katkı sayısını değiştirebilmeli.
- [ ] Katkılar ayrı yazarlık kayıtları olarak korunmalı; önceki yazarların paragrafları değiştirilememeli.
- [ ] Kilit süresi dolması, sayfa yenileme, bağlantı kesilmesi ve eşzamanlı iki yazar senaryoları test edilmeli.

**Kesin ürün varsayılanları:** minimum katkı 100 kelime; art arda katkı hakkı 3. Yazarın taslak kaydı serbesttir. Minimum kelime kontrolü yalnızca ortak metne katkı yayımlanırken uygulanır.


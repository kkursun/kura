# ERÜ TIP League — 3D Kura Çekimi

16 takım · ilk 8 ve son 8 ayrı · her takım 4 maç. three.js ile canlı, 3D kura sitesi. Kurulum ya da derleme gerekmez: sadece statik dosyalardan oluşur, GitHub Pages'te doğrudan çalışır.

## Kural

- Takımlar puan durumuna göre ikiye ayrılır: **İlk 8** ve **Son 8**.
- Her takım yalnızca **kendi grubundan 4 farklı** rakiple eşleşir. Gruplar arası maç olmaz.
- Grup başına 16, toplam 32 maç.
- Rakip sayıları sitedeki **Torbalar** ekranından değiştirilebilir. Eski 4 torbalı paylaşım linkleri açılmaya devam eder.

## Kura nasıl çekiliyor?

Her top **butona basınca** çekilir. Kura kendi kendine ilerlemez ve önceden hesaplanmaz: rastgele seçim butona basıldığı anda yapılır.

1. İlk 8'den rastgele bir takım çekilir.
2. O takımın 4 rakibi aynı gruptan sırayla çekilir. Sadece **kuralı bozmayan** toplar parlar ve çekilebilir.
3. Takımın rakipleri bitince sıradaki takıma geçilir. İlk 8 bitince Son 8'e geçilir. Önceki çekilişlerde zaten belli olan rakipler "önceden" olarak gösterilir.

Her çekilişten önce bilgisayar, kalan eşleşmelerin hâlâ tamamlanabildiğini kontrol eder. Bu yüzden kura **asla çıkmaza girmez**. Her adımda uygun toplar arasından eşit olasılıkla seçim yapılır. Testlerde 4000 kurada gruptaki her olası eşleşmenin olasılığı beklenen değere (4/7) oturuyor.

Fikstür 4 haftaya bölünür ve her takım her hafta tam 1 maç oynar. İstenirse **ev sahibi / deplasman** da atanır: her takım 2 ev, 2 deplasman oynar.

## Kullanım

- **Torbalar**: takım isimlerini düzenle. ⇅ simgelerine sırayla dokunarak iki takımın yerini değiştir. Lig adı ve kural da buradan değişir.
- **Kurayı Başlat** ilk topu çeker. Sonra büyük buton sıradaki çekilişi yazar (ör. "İlk 8'den rakip çek"). Her basış tam 1 top çeker. Top çekilirken yeni basışlar yok sayılır.
- **1× / 2× / 4×** animasyon hızını değiştirir. **Bitir** onay sorar, sonra kalan topları animasyonsuz çeker.
- Klavye: `Boşluk`, `Enter`, `→` ya da `PageDown` sonraki topu çeker, böylece sunum kumandası da çalışır. `F` tam ekran yapar (projeksiyonda kura için).
- Kura yarıda kalırsa (sayfa yenilenir ya da telefon sekmeyi kapatırsa) açıldığında kaldığı yerden devam eder.
- Kura bitince: **Metni kopyala** (WhatsApp'a yapıştırmaya hazır), **Linki paylaş** (sonucun tamamı linkin içinde, herkes aynı sonucu görür), **Fikstür** ve **Kura akışı** sekmeleri. Akış sekmesi her çekilişin kaç top arasından yapıldığını gösterir.
- Son kura tarayıcıda saklanır. Sayfa yenilense de sonuç kaybolmaz.

## GitHub Pages'te yayınlama

Site şu adreste yayında: **https://kkursun.github.io/kura/**

Her push'tan sonra site kendiliğinden güncellenir, genelde 1 dakika sürer. Yayın, `.github/workflows/pages.yml` ile ya da Pages'in "Deploy from a branch" ayarıyla yapılır. Durumu reponun **Actions** sekmesinden takip edebilirsin.

## Yerelde deneme

ES modülleri `file://` üzerinden çalışmaz, bu yüzden küçük bir sunucu gerekir:

```bash
python3 -m http.server 8000
# → http://localhost:8000
```

Algoritma testleri için:

```bash
node tests/draw.test.mjs
```

## Dosyalar

| Dosya | İçerik |
| --- | --- |
| `index.html` | Sayfa iskeleti |
| `css/style.css` | Tasarım (mobil uyumlu) |
| `js/teams.js` | **Varsayılan takımlar (puan durumu sırasıyla) ve gruplar.** Kalıcı değişiklik için burayı düzenle |
| `js/draw.js` | Kura algoritması, fikstür, paylaşım linki |
| `js/scene.js` | 3D sahne (fanuslar, toplar, kartlar, konfeti) |
| `js/main.js` | Arayüz ve kura akışı |
| `vendor/` | three.js r170 (MIT). CDN'e bağımlı olmamak için repoda tutuluyor |

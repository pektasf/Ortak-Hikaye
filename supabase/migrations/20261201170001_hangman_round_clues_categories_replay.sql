alter table private.hangman_dictionary add column if not exists definition text not null default '';
alter table private.hangman_room_secrets add column if not exists definition text not null default '';
alter table private.hangman_room_round_history add column if not exists definition text not null default '';
alter table public.hangman_rooms add column if not exists category_filter text not null default 'Karışık';

update private.hangman_dictionary d set definition=v.definition from (values
('bulut','Atmosferde su damlacıkları veya buz kristallerinden oluşan gökyüzü kütlesi.'),
('çamlık','Çam ağaçlarının yoğun olarak bulunduğu ormanlık alan.'),
('deniz','Karalarla çevrili olmayan geniş tuzlu su kütlesi.'),
('gökkuşağı','Işığın yağmur damlalarında kırılmasıyla görülen renkli yay.'),
('lavanta','Mor çiçekleri ve hoş kokusuyla bilinen aromatik bitki.'),
('menekşe','Genellikle mor tonlarında çiçek açan küçük süs bitkisi.'),
('okyanus','Dünya yüzeyinin büyük bölümünü kaplayan çok geniş tuzlu su kütlesi.'),
('orman','Ağaçların ve çeşitli canlıların oluşturduğu geniş doğal ekosistem.'),
('papatya','Beyaz taç yaprakları ve sarı merkeziyle tanınan kır çiçeği.'),
('şelale','Bir akarsuyun yüksekten dökülerek aşağıya aktığı doğal oluşum.'),
('şimşek','Elektrik boşalmasının gökyüzünde görülen parlak ışığı.'),
('yağmur','Bulutlardaki su damlalarının yeryüzüne düşmesiyle oluşan yağış.'),
('anahtar','Kilit açıp kapatmaya yarayan metal araç.'),
('çerçeve','Bir resmi veya fotoğrafı çevreleyen kenarlık.'),
('dürbün','Uzaktaki nesneleri daha büyük görmeyi sağlayan optik araç.'),
('fener','Karanlıkta çevreyi aydınlatan taşınabilir ışık kaynağı.'),
('makas','Malzemeleri kesmeye yarayan iki ağızlı araç.'),
('merdiven','Yüksek bir yere çıkıp inmeyi sağlayan basamaklı yapı.'),
('pusula','Yönleri, özellikle kuzeyi bulmaya yarayan araç.'),
('şemsiye','Yağmurdan veya güneşten korunmak için açılan eşya.'),
('termos','İçeceğin sıcaklığını veya soğukluğunu koruyan kap.'),
('valiz','Yolculukta eşya taşımak için kullanılan büyük çanta.'),
('balkon','Bir binanın dışarıya uzanan, korkulukla çevrili açık bölümü.'),
('dolap','Eşyaları saklamak için kullanılan kapaklı mobilya.'),
('halı','Zemin üzerine serilen dokuma veya makine yapımı tekstil ürünü.'),
('kaşık','Yemek yemeye veya sıvı ölçmeye yarayan mutfak gereci.'),
('koltuk','Bir veya birkaç kişinin oturması için tasarlanmış mobilya.'),
('mutfak','Yemek hazırlanan ve pişirilen ev bölümü.'),
('pencere','Bir yapının ışık ve hava almasını sağlayan açıklık.'),
('perde','Pencereyi örtmek veya ışığı azaltmak için kullanılan kumaş.'),
('tabak','Yemek servis etmek için kullanılan sığ kap.'),
('yastık','Baş veya sırt desteği sağlayan yumuşak eşya.'),
('bulmaca','Çözmek için düşünme ve akıl yürütme gerektiren soru veya oyun.'),
('dostluk','İnsanlar arasında güven ve sevgiye dayanan yakın ilişki.'),
('güneş','Dünya''ya ışık ve ısı sağlayan, Güneş Sistemi''nin merkezindeki yıldız.'),
('hatıra','Geçmişte yaşanan bir olayın zihinde kalan izi.'),
('keşif','Daha önce bilinmeyen bir şeyi bulma veya ortaya çıkarma.'),
('macera','Beklenmedik olaylar ve heyecan içeren serüven.'),
('özgürlük','Kişinin kendi kararlarını verebilme durumu.'),
('sürpriz','Beklenmedik anda ortaya çıkan şaşırtıcı olay veya armağan.'),
('yıldız','Kendi ışığını üreten, uzayda bulunan sıcak gaz küresi.'),
('zaman','Olayların geçmişten geleceğe sıralanmasını sağlayan kavram.'),
('kaplumbağa','Sert kabuğu bulunan, yavaş hareket eden sürüngen.'),
('kelebek','Tırtıl ve koza evrelerinden geçen kanatlı böcek.'),
('kirpi','Dikenlerini savunma amacıyla kullanan küçük memeli.'),
('leylek','Uzun bacaklı ve gagalı, göç eden büyük kuş.'),
('penguen','Uçamayan, iyi yüzebilen kuş.'),
('sincap','Ağaçlarda yaşayan, uzun kuyruklu kemirgen.'),
('yunus','Denizlerde yaşayan, zekâsı yüksek memeli.'),
('zürafa','Uzun boynu ve bacaklarıyla tanınan Afrika memelisi.'),
('heykel','Taş, metal veya ahşaptan yapılan üç boyutlu sanat eseri.'),
('kamera','Fotoğraf veya video kaydetmeye yarayan cihaz.'),
('kitap','Bilgi veya anlatı içeren basılı ya da dijital eser.'),
('masal','Olağanüstü olayların anlatıldığı hayal ürünü hikâye.'),
('melodi','Müzik eserinde akılda kalan ezgi.'),
('nota','Müzik seslerinin yüksekliğini ve süresini gösteren işaret.'),
('ressam','Resim sanatıyla eser üreten kişi.'),
('roman','Kişileri ve olayları ayrıntılı anlatan uzun kurmaca eser.'),
('sahne','Tiyatro veya gösterilerin sergilendiği alan.'),
('şiir','Duygu ve düşünceleri imgelerle anlatan edebî tür.'),
('atölye','Üretim, onarım veya sanatsal çalışma yapılan yer.'),
('bahçe','Bitki yetiştirmek veya dinlenmek için düzenlenen açık alan.'),
('hastane','Hastalıkların tanı ve tedavisinin yapıldığı sağlık kurumu.'),
('istasyon','Tren veya toplu taşıma araçlarının durduğu yer.'),
('koridor','Bir yapıda odaları birbirine bağlayan geçiş alanı.'),
('kütüphane','Kitap ve bilgi kaynaklarının toplandığı ve kullanıma sunulduğu yer.'),
('liman','Gemilerin yanaştığı, yük ve yolcu işlemlerinin yapıldığı kıyı tesisi.'),
('müze','Tarihî, bilimsel veya sanatsal eserlerin korunduğu kurum.'),
('saray','Hükümdarların veya devlet yöneticilerinin yaşadığı görkemli yapı.'),
('tiyatro','Oyuncuların sahnede hikâye canlandırdığı gösteri sanatı.'),
('avukat','Hukuk alanında kişileri temsil eden ve haklarını savunan hukukçu.'),
('çiftçi','Toprağı işleyerek tarım yapan veya hayvan yetiştiren kişi.'),
('doktor','Hastalıkları teşhis ve tedavi eden hekim.'),
('eczacı','İlaçlar ve doğru kullanımları hakkında uzman kişi.'),
('gazeteci','Haber toplayan, araştıran ve kamuoyuna aktaran kişi.'),
('marangoz','Ahşabı işleyerek mobilya ve eşya yapan usta.'),
('mimar','Binaların ve mekânların tasarımını yapan uzman.'),
('pilot','Uçak veya başka hava araçlarını kullanan kişi.'),
('terzi','Giysi diken ve onaran usta.'),
('bisiklet','İki tekerlekli, pedalla hareket ettirilen taşıt.'),
('gemi','Denizlerde yolcu veya yük taşıyan büyük araç.'),
('kayık','Küçük boyutlu, kürekle veya motorla hareket ettirilen su taşıtı.'),
('otobüs','Çok sayıda yolcu taşıyan karayolu aracı.'),
('roket','Tepki kuvvetiyle itilen, uzaya araç taşıyabilen taşıt.'),
('taksi','Yolcuları ücret karşılığında istedikleri yere götüren otomobil.'),
('tramvay','Raylar üzerinde çalışan elektrikli şehir içi taşıma aracı.'),
('tren','Raylar üzerinde lokomotifin çektiği vagonlardan oluşan taşıt.'),
('uçak','Kanatları sayesinde havada uçan motorlu taşıt.'),
('vapur','Kıyı hatlarında yolcu taşıyan gemi.'),
('çilek','Kırmızı, küçük çekirdekleri dış yüzeyinde bulunan tatlı meyve.'),
('fasulye','Taze sebze veya kuru bakliyat olarak tüketilen bitki.'),
('ıspanak','Yaprakları sebze olarak tüketilen bitki.'),
('karpuz','İçi çoğunlukla kırmızı, su oranı yüksek yaz meyvesi.'),
('kiraz','Uzun saplı, çekirdekli ve genellikle kırmızı meyve.'),
('mandalina','Kolay soyulan, aromatik turunçgil meyvesi.'),
('mercimek','Protein bakımından zengin küçük taneli baklagil.'),
('nohut','Yemeklerde ve humus yapımında kullanılan baklagil.'),
('patlıcan','Mor kabuklu, yemeklerde sık kullanılan sebze.'),
('portakal','Turuncu kabuklu, sulu turunçgil meyvesi.')
) as v(word,definition) where d.word=v.word;

insert into private.hangman_dictionary(word,category,definition,is_active) values
('panda','Hayvanlar','Göz çevresindeki siyah lekeleriyle tanınan, bambuyla beslenen ayı türü.',true),
('tilki','Hayvanlar','Sivri kulaklı ve uzun kuyruklu yabani memeli.',true),
('aşçı','Meslekler','Yemek hazırlayan ve pişiren kişi.',true),
('atom','Bilim','Bir elementin kimyasal özelliklerini taşıyan en küçük yapı birimi.',true),
('hücre','Bilim','Canlıların yapı ve işlev bakımından temel birimi.',true),
('enerji','Bilim','İş yapabilme veya değişim oluşturabilme kapasitesi.',true),
('gezegen','Bilim','Bir yıldızın çevresinde dolanan, kendi ışığını üretmeyen gök cismi.',true),
('mikrop','Bilim','Mikroskopla incelenebilen çok küçük canlı veya biyolojik etken.',true),
('molekül','Bilim','Atomların kimyasal bağlarla birleşmesiyle oluşan yapı.',true),
('deney','Bilim','Bir varsayımı sınamak için kontrollü biçimde yapılan çalışma.',true),
('kuvvet','Bilim','Bir cismin hareketini veya şeklini değiştirebilen etki.',true),
('madde','Bilim','Kütlesi ve hacmi olan, uzayda yer kaplayan her şey.',true),
('teleskop','Bilim','Uzak gök cisimlerini gözlemlemeye yarayan optik araç.',true),
('yazılım','Teknoloji','Bilgisayara hangi işlemleri yapacağını söyleyen programlar bütünü.',true),
('robot','Teknoloji','Görevleri otomatik yerine getirebilen programlanabilir makine.',true),
('ekran','Teknoloji','Elektronik cihazlarda görüntü ve bilgilerin gösterildiği yüzey.',true),
('klavye','Teknoloji','Bilgisayara yazı ve komut girmek için kullanılan tuşlu araç.',true),
('modem','Teknoloji','Cihazların internet bağlantısı kurmasını sağlayan ağ cihazı.',true),
('sensör','Teknoloji','Isı, ışık veya hareket gibi değişimleri algılayan bileşen.',true),
('piksel','Teknoloji','Dijital görüntüyü oluşturan en küçük renkli nokta.',true),
('sunucu','Teknoloji','Ağdaki cihazlara veri veya hizmet sağlayan bilgisayar sistemi.',true),
('işlemci','Teknoloji','Bilgisayardaki komutları işleyen temel elektronik birim.',true),
('devre','Teknoloji','Elektrik akımının dolaşabildiği iletken ve bileşenlerden oluşan yol.',true),
('şifre','Teknoloji','Bir hesaba veya bilgiye erişimi koruyan gizli karakter dizisi.',true),
('futbol','Spor','İki takımın topu rakip kaleye sokmaya çalıştığı takım oyunu.',true),
('basketbol','Spor','Topun rakip potaya atıldığı, beşer kişilik takımlarla oynanan spor.',true),
('voleybol','Spor','Topun file üzerinden karşı sahaya gönderildiği takım oyunu.',true),
('tenis','Spor','Raketle topun ağ üzerinden karşı sahaya gönderildiği spor.',true),
('yüzme','Spor','Suda kol ve bacak hareketleriyle ilerleme etkinliği.',true),
('koşu','Spor','Adımları hızlandırarak yapılan atletizm dalı.',true),
('güreş','Spor','Rakibi tekniklerle kontrol etmeye dayalı mücadele sporu.',true),
('kayak','Spor','Kar üzerinde özel ayaklıklarla kayarak yapılan spor.',true),
('maraton','Spor','42 kilometre 195 metre uzunluğundaki uzun mesafe koşusu.',true),
('hakem','Spor','Müsabakanın kurallara uygun yürütülmesini sağlayan görevli.',true),
('imparator','Tarih','Bir imparatorluğu yöneten hükümdar.',true),
('antlaşma','Tarih','Taraflar veya devletler arasında yapılan bağlayıcı anlaşma.',true),
('savaş','Tarih','Devletler veya topluluklar arasında silahlı çatışma.',true),
('uygarlık','Tarih','Bir toplumun kurum, bilgi, sanat ve yaşam biçiminin bütünü.',true),
('arkeoloji','Tarih','Geçmiş toplumları maddi kalıntılar üzerinden inceleyen bilim.',true),
('kale','Tarih','Savunma amacıyla yapılmış, surlarla çevrili korunaklı yapı.',true),
('hanedan','Tarih','Yönetimin aynı aile içinde kuşaktan kuşağa geçtiği hükümdar ailesi.',true),
('ferman','Tarih','Hükümdarın verdiği yazılı emir veya karar.',true),
('yazıt','Tarih','Taş veya başka dayanıklı yüzeylere kazınmış tarihî metin.',true),
('anıt','Tarih','Bir kişiyi, olayı veya dönemi hatırlatmak için yapılan eser.',true),
('ritim','Müzik','Seslerin ve vuruşların zaman içindeki düzeni.',true),
('beste','Müzik','Bir müzik eserinin oluşturulmuş ezgi ve düzenlemesi.',true),
('keman','Müzik','Yayla çalınan dört telli yaylı çalgı.',true),
('gitar','Müzik','Genellikle altı telli, parmakla veya pena ile çalınan çalgı.',true),
('piyano','Müzik','Tuşlarıyla çalınan, tellere çekiçlerle vurulan klavyeli çalgı.',true),
('davul','Müzik','Gerilmiş yüzeye vurularak çalınan vurmalı çalgı.',true),
('flüt','Müzik','Üflenerek çalınan, delikleriyle farklı sesler çıkarılan çalgı.',true),
('konser','Müzik','Müzisyenlerin dinleyici önünde canlı performans sunduğu etkinlik.',true),
('akor','Müzik','Birden fazla sesin aynı anda duyulmasıyla oluşan ses birleşimi.',true),
('şarkı','Müzik','Söz ve ezginin birlikte seslendirildiği müzik eseri.',true)
on conflict do nothing;

update private.hangman_room_secrets s set definition=d.definition from private.hangman_dictionary d where d.word=s.secret_word and coalesce(s.definition,'')='';
update private.hangman_room_round_history h set definition=d.definition from private.hangman_dictionary d where d.word=h.secret_word and coalesce(h.definition,'')='';

create or replace function public.create_hangman_room(p_title text,p_max_players integer,p_total_rounds integer,p_category text)
returns jsonb language plpgsql security definer set search_path to 'public','private','extensions'
as $function$
declare v_room public.hangman_rooms%rowtype; v_code text; v_available integer;
begin
 if auth.uid() is null then raise exception 'Oda oluşturmak için giriş yapmalısın.'; end if;
 if p_max_players not between 2 and 8 then raise exception 'Oyuncu sayısı 2–8 arasında olmalı.'; end if;
 if p_total_rounds not in (3,5,10) then raise exception 'Oyun 3, 5 veya 10 kelimelik olabilir.'; end if;
 select count(*)::integer into v_available from private.hangman_dictionary where is_active and (p_category='Karışık' or category=p_category);
 if p_category is null or v_available<p_total_rounds then raise exception 'Seçilen kategoride bu oyun uzunluğu için yeterli kelime yok.'; end if;
 loop v_code:=upper(substr(encode(extensions.gen_random_bytes(8),'hex'),1,6)); exit when not exists(select 1 from public.hangman_rooms where invite_code=v_code); end loop;
 insert into public.hangman_rooms(invite_code,title,moderator_id,max_players,total_rounds,current_round,category_filter)
 values(v_code,coalesce(nullif(btrim(p_title),''),'Adam Asmaca'),auth.uid(),p_max_players,p_total_rounds,0,p_category) returning * into v_room;
 insert into public.hangman_room_players(room_id,user_id,position) values(v_room.id,auth.uid(),1);
 return jsonb_build_object('room_id',v_room.id,'invite_code',v_room.invite_code);
end $function$;;
create or replace function public.create_hangman_room(p_title text,p_max_players integer,p_total_rounds integer)
returns jsonb language sql security definer set search_path to 'public','private','extensions'
as $function$ select public.create_hangman_room(p_title,p_max_players,p_total_rounds,'Karışık'); $function$;

CREATE OR REPLACE FUNCTION public.start_hangman_room(p_room_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private'
AS $function$
declare
  v_room public.hangman_rooms%rowtype;
  v_word private.hangman_dictionary%rowtype;
  v_count integer;
begin
  select * into v_room from public.hangman_rooms where id=p_room_id for update;
  if not found or v_room.moderator_id is distinct from auth.uid() then
    raise exception 'Oyunu yalnızca kurucusu başlatabilir.';
  end if;
  if v_room.status<>'waiting' then raise exception 'Oyun zaten başlatılmış veya bitmiş.'; end if;
  select count(*)::integer into v_count from public.hangman_room_players where room_id=p_room_id;
  if v_count<2 then raise exception 'Oyunu başlatmak için en az iki oyuncu gerekli.'; end if;
  select * into v_word from private.hangman_dictionary
  where is_active and char_length(word) between 4 and 12
    and (v_room.category_filter='Karışık' or category=v_room.category_filter)
  order by random() limit 1;
  if not found then raise exception 'Sözlükte kullanılabilir kelime bulunamadı.'; end if;

  insert into private.hangman_room_secrets(room_id,secret_word,category,definition,guessed_letters,guessed_positions)
  values(p_room_id,v_word.word,v_word.category,v_word.definition,'{}','{}')
  on conflict(room_id) do update
  set secret_word=excluded.secret_word,category=excluded.category,definition=excluded.definition,
      guessed_letters='{}',guessed_positions='{}';

  update public.hangman_rooms
  set status='running',started_at=now(),finished_at=null,wrong_guesses=0,
      current_turn_position=1,current_round=1,winner_id=null,
      consecutive_guesses=0,turn_started_at=now(),turn_seconds=20
  where id=p_room_id;
end;
$function$
;
CREATE OR REPLACE FUNCTION private.submit_hangman_action(p_room_id uuid, p_action text, p_value text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private', 'extensions'
AS $function$
declare
  v_room public.hangman_rooms%rowtype;
  v_secret private.hangman_room_secrets%rowtype;
  v_next_word private.hangman_dictionary%rowtype;
  v_value text;
  v_letter text;
  v_position integer;
  v_correct boolean := false;
  v_solved boolean := false;
  v_round_finished boolean := false;
  v_wrong integer;
  v_player_count integer;
  v_next_position integer;
  v_guess_count integer;
  v_duration integer;
  v_points integer := 0;
  v_champion uuid;
  v_now timestamptz := clock_timestamp();
begin
  if auth.uid() is null then raise exception 'Önce giriş yapmalısın.'; end if;

  select * into v_room
  from public.hangman_rooms
  where id=p_room_id
  for update;

  if not found or v_room.status <> 'running' then
    raise exception 'Oyun şu anda tahmin kabul etmiyor.';
  end if;

  if not exists (
    select 1 from public.hangman_room_players
    where room_id=p_room_id and user_id=auth.uid()
      and position=v_room.current_turn_position
  ) then
    raise exception 'Şu an başka bir oyuncunun sırası.';
  end if;

  if v_room.turn_started_at is not null
     and v_now >= v_room.turn_started_at + make_interval(secs => v_room.turn_seconds) then
    select count(*)::integer into v_player_count
    from public.hangman_room_players where room_id=p_room_id;
    v_next_position := v_room.current_turn_position + 1;
    if v_next_position > v_player_count then v_next_position := 1; end if;
    update public.hangman_rooms
    set current_turn_position=v_next_position,
        consecutive_guesses=0,
        turn_started_at=v_now
    where id=p_room_id;
    return jsonb_build_object('turn_expired',true,'correct',false,'round_finished',false);
  end if;

  select * into v_secret
  from private.hangman_room_secrets
  where room_id=p_room_id
  for update;

  if p_action = 'letter' then
    v_letter := upper(btrim(coalesce(p_value,'')));
    if char_length(v_letter) <> 1 or v_letter !~ '^[A-ZÇĞİÖŞÜ]$' then
      raise exception 'Tek bir Türkçe harf seçmelisin.';
    end if;

    select min(pos)::integer into v_position
    from generate_series(1,char_length(v_secret.secret_word)) as gs(pos)
    where upper(substr(v_secret.secret_word,pos,1))=v_letter
      and not (pos=any(v_secret.guessed_positions));

    if v_position is null then
      if v_letter=any(v_secret.guessed_letters) then
        raise exception 'Bu harfin açılabilecek başka bir konumu kalmadı.';
      end if;
      v_correct := false;
      update private.hangman_room_secrets
      set guessed_letters=array_append(guessed_letters,v_letter)
      where room_id=p_room_id;
    else
      v_correct := true;
      update private.hangman_room_secrets
      set guessed_positions=array_append(guessed_positions,v_position),
          guessed_letters=case when v_letter=any(guessed_letters)
            then guessed_letters else array_append(guessed_letters,v_letter) end
      where room_id=p_room_id;
    end if;

    insert into public.hangman_room_guesses(room_id,player_id,letter,is_correct,round_number)
    values(p_room_id,auth.uid(),v_letter,v_correct,v_room.current_round);

  elsif p_action = 'word' then
    v_value := upper(btrim(coalesce(p_value,'')));
    if char_length(v_value) < 2 or char_length(v_value) > 30 then
      raise exception 'Geçerli bir kelime yazmalısın.';
    end if;
    v_correct := v_value=upper(v_secret.secret_word);
    insert into public.hangman_room_word_guesses(room_id,player_id,guessed_word,is_correct,round_number)
    values(p_room_id,auth.uid(),v_value,v_correct,v_room.current_round);

    if v_correct then
      update private.hangman_room_secrets
      set guessed_positions=(
        select coalesce(array_agg(pos order by pos),'{}'::integer[])
        from generate_series(1,char_length(v_secret.secret_word)) as gs(pos)
      )
      where room_id=p_room_id;
    end if;

  elsif p_action = 'joker' then
    if exists(select 1 from public.hangman_room_jokers where room_id=p_room_id and player_id=auth.uid()) then
      raise exception 'Joker hakkını bu oyunda zaten kullandın.';
    end if;

    select gs.pos::integer into v_position
    from generate_series(1,char_length(v_secret.secret_word)) as gs(pos)
    where not (gs.pos=any(v_secret.guessed_positions))
    order by random()
    limit 1;

    if v_position is null then raise exception 'Açılabilecek harf kalmadı.'; end if;

    insert into public.hangman_room_jokers(room_id,player_id)
    values(p_room_id,auth.uid());

    update private.hangman_room_secrets
    set guessed_positions=array_append(guessed_positions,v_position)
    where room_id=p_room_id;
    v_correct := true;
  else
    raise exception 'Geçersiz oyun işlemi.';
  end if;

  select * into v_secret from private.hangman_room_secrets where room_id=p_room_id;
  v_solved := cardinality(v_secret.guessed_positions) >= char_length(v_secret.secret_word);
  v_wrong := v_room.wrong_guesses
    + case when (p_action='letter' or p_action='word') and not v_correct then 1 else 0 end;
  v_round_finished := v_solved or v_wrong >= 6;

  if p_action='letter' and v_correct then v_points := 1; end if;

  if v_round_finished then
    if v_solved then
      v_duration := greatest(0,floor(extract(epoch from (v_now-v_room.started_at)))::integer);
      v_points := v_points + 8 + greatest(0,5-floor(v_duration/30.0)::integer);
    else
      v_duration := greatest(0,floor(extract(epoch from (v_now-v_room.started_at)))::integer);
    end if;

    if v_points > 0 then
      update public.hangman_room_players
      set score=score+v_points
      where room_id=p_room_id and user_id=auth.uid();
    end if;

    select (
      (select count(*) from public.hangman_room_guesses
       where room_id=p_room_id and round_number=v_room.current_round)
      +
      (select count(*) from public.hangman_room_word_guesses
       where room_id=p_room_id and round_number=v_room.current_round)
      +
      (select count(*) from public.hangman_room_jokers j
       where j.room_id=p_room_id and j.used_at >= v_room.started_at)
    )::integer into v_guess_count;

    insert into private.hangman_room_round_history(
      room_id,round_number,secret_word,category,definition,winner_id,guess_count,
      wrong_guesses,duration_seconds,started_at,finished_at
    ) values(
      p_room_id,v_room.current_round,v_secret.secret_word,v_secret.category,v_secret.definition,
      case when v_solved then auth.uid() else null end,v_guess_count,
      v_wrong,v_duration,v_room.started_at,v_now
    );

    if v_room.current_round < v_room.total_rounds then
      select * into v_next_word
      from private.hangman_dictionary d
      where d.is_active and char_length(d.word) between 4 and 12
        and (v_room.category_filter='Karışık' or d.category=v_room.category_filter)
        and not exists(
          select 1 from private.hangman_room_round_history h
          where h.room_id=p_room_id and h.secret_word=d.word
        )
      order by random()
      limit 1;

      if not found then raise exception 'Sözlükte yeni tur için yeterli kelime kalmadı.'; end if;

      update private.hangman_room_secrets
      set secret_word=v_next_word.word,category=v_next_word.category,definition=v_next_word.definition,
          guessed_letters='{}',guessed_positions='{}'
      where room_id=p_room_id;

      select count(*)::integer into v_player_count
      from public.hangman_room_players where room_id=p_room_id;
      v_next_position := v_room.current_turn_position + 1;
      if v_next_position > v_player_count then v_next_position := 1; end if;

      update public.hangman_rooms
      set current_round=current_round+1,wrong_guesses=0,
          current_turn_position=v_next_position,consecutive_guesses=0,
          started_at=v_now,turn_started_at=v_now,winner_id=null
      where id=p_room_id;
    else
      select p.user_id into v_champion
      from public.hangman_room_players p
      left join (
        select winner_id,count(*)::integer as solved
        from private.hangman_room_round_history
        where room_id=p_room_id and winner_id is not null
        group by winner_id
      ) h on h.winner_id=p.user_id
      left join (
        select player_id,count(*)::integer as correct
        from public.hangman_room_guesses
        where room_id=p_room_id and is_correct
        group by player_id
      ) g on g.player_id=p.user_id
      where p.room_id=p_room_id
      order by p.score desc,coalesce(h.solved,0) desc,
               coalesce(g.correct,0) desc,p.position asc
      limit 1;

      update public.hangman_rooms
      set status='finished',finished_at=v_now,winner_id=v_champion,
          wrong_guesses=v_wrong,turn_started_at=null
      where id=p_room_id;
    end if;
  else
    select count(*)::integer into v_player_count
    from public.hangman_room_players where room_id=p_room_id;

    if p_action='joker' then
      -- A joker reveals one position without consuming the player's turn.
      update public.hangman_rooms
      set wrong_guesses=v_wrong
      where id=p_room_id;
    elsif p_action='letter' and v_correct and coalesce(v_room.consecutive_guesses,0)=0 then
      update public.hangman_rooms
      set wrong_guesses=v_wrong,consecutive_guesses=1
      where id=p_room_id;
    else
      v_next_position := v_room.current_turn_position + 1;
      if v_next_position > v_player_count then v_next_position := 1; end if;
      update public.hangman_rooms
      set wrong_guesses=v_wrong,current_turn_position=v_next_position,
          consecutive_guesses=0,turn_started_at=v_now
      where id=p_room_id;
    end if;
  end if;

  return jsonb_build_object(
    'correct',v_correct,
    'solved',v_solved,
    'finished',(v_room.current_round=v_room.total_rounds and v_round_finished),
    'round_finished',v_round_finished,
    'round_number',v_room.current_round,
    'points_awarded',v_points,
    'turn_expired',false
  );
end;
$function$
;
CREATE OR REPLACE FUNCTION public.get_hangman_room_status(p_room_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private'
AS $function$
declare
  v_room public.hangman_rooms%rowtype;
  v_secret private.hangman_room_secrets%rowtype;
  v_player uuid;
begin
  if auth.uid() is null or not exists(
    select 1 from public.hangman_room_players
    where room_id=p_room_id and user_id=auth.uid()
  ) then raise exception 'Bu oyun odasına erişimin yok.'; end if;

  select * into v_room from public.hangman_rooms where id=p_room_id;
  if not found then raise exception 'Oyun odası bulunamadı.'; end if;
  select * into v_secret from private.hangman_room_secrets where room_id=p_room_id;
  select user_id into v_player from public.hangman_room_players
  where room_id=p_room_id and position=v_room.current_turn_position;

  return jsonb_build_object(
    'room',jsonb_build_object(
      'id',v_room.id,'invite_code',v_room.invite_code,'title',v_room.title,
      'moderator_id',v_room.moderator_id,'status',v_room.status,
      'max_players',v_room.max_players,'current_turn_position',v_room.current_turn_position,
      'wrong_guesses',v_room.wrong_guesses,'winner_id',v_room.winner_id,
      'started_at',v_room.started_at,'finished_at',v_room.finished_at,
      'current_round',v_room.current_round,'total_rounds',v_room.total_rounds,
      'turn_started_at',v_room.turn_started_at,'turn_seconds',v_room.turn_seconds,
      'consecutive_guesses',v_room.consecutive_guesses,'category_filter',v_room.category_filter
    ),
    'masked_word',case when v_room.status='finished' then v_secret.secret_word
      else (
        select string_agg(
          case when pos=any(v_secret.guessed_positions) then substr(v_secret.secret_word,pos,1) else '_' end,
          ' ' order by pos
        )
        from generate_series(1,char_length(v_secret.secret_word)) as gs(pos)
      ) end,
    'category',v_secret.category,'definition',v_secret.definition,
    'guessed_letters',to_jsonb(coalesce(v_secret.guessed_letters,'{}')),
    'remaining_letter_counts',(
      select coalesce(jsonb_object_agg(letter,remaining_count),'{}'::jsonb)
      from (
        select upper(substr(v_secret.secret_word,pos,1)) as letter,count(*)::integer as remaining_count
        from generate_series(1,char_length(v_secret.secret_word)) as gs(pos)
        where not (pos=any(v_secret.guessed_positions))
          and upper(substr(v_secret.secret_word,pos,1))=any(v_secret.guessed_letters)
        group by upper(substr(v_secret.secret_word,pos,1))
      ) remaining
    ),
    'joker_used',exists(
      select 1 from public.hangman_room_jokers
      where room_id=p_room_id and player_id=auth.uid()
    ),
    'players',(select coalesce(jsonb_agg(
      jsonb_build_object(
        'user_id',p.user_id,'display_name',coalesce(pr.display_name,'Oyuncu'),
        'position',p.position,'score',p.score,
        'solved_words',(select count(*)::integer from private.hangman_room_round_history h where h.room_id=p_room_id and h.winner_id=p.user_id),
        'correct_letters',(select count(*)::integer from public.hangman_room_guesses g where g.room_id=p_room_id and g.player_id=p.user_id and g.is_correct),
        'wrong_letters',((select count(*)::integer from public.hangman_room_guesses g where g.room_id=p_room_id and g.player_id=p.user_id and not g.is_correct)+(select count(*)::integer from public.hangman_room_word_guesses wg where wg.room_id=p_room_id and wg.player_id=p.user_id and not wg.is_correct)),
        'total_guesses',((select count(*)::integer from public.hangman_room_guesses g where g.room_id=p_room_id and g.player_id=p.user_id)+(select count(*)::integer from public.hangman_room_word_guesses wg where wg.room_id=p_room_id and wg.player_id=p.user_id)),
        'best_solve_seconds',(select min(h.duration_seconds) from private.hangman_room_round_history h where h.room_id=p_room_id and h.winner_id=p.user_id)
      ) order by p.position),'[]'::jsonb)
      from public.hangman_room_players p join public.profiles pr on pr.id=p.user_id
      where p.room_id=p_room_id),
    'guesses',(select coalesce(jsonb_agg(jsonb_build_object(
      'letter',g.letter,'is_correct',g.is_correct,'player_id',g.player_id,
      'display_name',coalesce(pr.display_name,'Oyuncu'),'created_at',g.created_at,
      'round_number',g.round_number,'guess_type','letter'
    ) order by g.id),'[]'::jsonb)
      from public.hangman_room_guesses g join public.profiles pr on pr.id=g.player_id
      where g.room_id=p_room_id),
    'word_guesses',(select coalesce(jsonb_agg(jsonb_build_object(
      'word',g.guessed_word,'is_correct',g.is_correct,'player_id',g.player_id,
      'display_name',coalesce(pr.display_name,'Oyuncu'),'created_at',g.created_at,
      'round_number',g.round_number
    ) order by g.id),'[]'::jsonb)
      from public.hangman_room_word_guesses g join public.profiles pr on pr.id=g.player_id
      where g.room_id=p_room_id),
    'word_history',(select coalesce(jsonb_agg(jsonb_build_object(
      'round_number',h.round_number,'word',h.secret_word,'category',h.category,'definition',h.definition,
      'winner_id',h.winner_id,'winner_name',coalesce(pr.display_name,'Bulunamadı'),
      'guess_count',h.guess_count,'wrong_guesses',h.wrong_guesses,
      'duration_seconds',h.duration_seconds,'solved',h.winner_id is not null,
      'finished_at',h.finished_at
    ) order by h.round_number),'[]'::jsonb)
      from private.hangman_room_round_history h left join public.profiles pr on pr.id=h.winner_id
      where h.room_id=p_room_id),
    'round_reveal',(select jsonb_build_object('round_number',h.round_number,'word',h.secret_word,'category',h.category,'definition',h.definition,'solved',h.winner_id is not null,'winner_name',coalesce(pr.display_name,'Bulunamadı')) from private.hangman_room_round_history h left join public.profiles pr on pr.id=h.winner_id where h.room_id=p_room_id and h.finished_at >= now()-interval '7 seconds' order by h.round_number desc limit 1),
    'active_player_id',v_player,
    'secret_revealed',v_room.status='finished'
  );
end;
$function$
;

revoke all on function public.create_hangman_room(text,integer,integer,text) from public,anon;
grant execute on function public.create_hangman_room(text,integer,integer,text) to authenticated;
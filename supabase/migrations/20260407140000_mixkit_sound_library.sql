-- Expande a biblioteca oficial com Mixkit Stock Music (royalty-free).
-- Mantém as faixas SoundHelix (sh-*). Licença: https://mixkit.co/license/#musicFree

insert into public.sounds (id, title, artist, category, duration, url, color, emoji, sort_order, active)
values
  ('mk-745',  'House Vibez',           'Lily J',             'trending', 150, 'https://assets.mixkit.co/music/745/745.mp3',   '#FF2D75', '🔥', 1,  true),
  ('mk-403',  'NBA Type Beat',         'Arulo',              'trending', 140, 'https://assets.mixkit.co/music/403/403.mp3',   '#FF1744', '📈', 2,  true),
  ('mk-841',  'Tonight',               'Michael Ramir C.',   'trending', 155, 'https://assets.mixkit.co/music/841/841.mp3',   '#7B2FFF', '✨', 3,  true),
  ('mk-371',  'Cat Walk',              'Arulo',              'dance',    145, 'https://assets.mixkit.co/music/371/371.mp3',   '#E91E63', '🐱', 4,  true),
  ('mk-621',  'Ukulele Smile',         'Mixkit',             'pop',      130, 'https://assets.mixkit.co/music/621/621.mp3',   '#FFB020', '☀️', 5,  true),
  ('mk-5',    'Happy Days',            'Mixkit',             'pop',      120, 'https://assets.mixkit.co/music/5/5.mp3',       '#F48FB1', '😊', 6,  true),
  ('mk-1116', 'Pick It Up',            'Mixkit',             'energy',   135, 'https://assets.mixkit.co/music/1116/1116.mp3', '#00E676', '🚀', 7,  true),
  ('mk-851',  'Me and You',            'Mixkit',             'chill',    160, 'https://assets.mixkit.co/music/851/851.mp3',   '#3DDC97', '💚', 8,  true),
  ('mk-420',  'Acid Party',            'Arulo',              'dance',    150, 'https://assets.mixkit.co/music/420/420.mp3',   '#AA00FF', '🪩', 9,  true),
  ('mk-676',  'Epical Drums',          'Grigoriy Nuzhny',    'epic',     140, 'https://assets.mixkit.co/music/676/676.mp3',   '#FFC107', '🥁', 10, true),
  ('mk-706',  'Games Music',           'Grigoriy Nuzhny',    'energy',   130, 'https://assets.mixkit.co/music/706/706.mp3',   '#00C2FF', '🎮', 11, true),
  ('mk-64',   'Dark Shadows',          'Ahjay Stelino',      'epic',     155, 'https://assets.mixkit.co/music/64/64.mp3',     '#5C6BC0', '🌑', 12, true),
  ('mk-76',   'Epic Games',            'Ahjay Stelino',      'epic',     145, 'https://assets.mixkit.co/music/76/76.mp3',     '#FF5C39', '🎬', 13, true),
  ('mk-565',  'Fallen',                'Eugenio Mininni',    'chill',    170, 'https://assets.mixkit.co/music/565/565.mp3',   '#26C6DA', '🌊', 14, true),
  ('mk-270',  'Shark Thank',           'Arulo',              'energy',   125, 'https://assets.mixkit.co/music/270/270.mp3',   '#00BCD4', '⚡', 15, true),
  ('mk-464',  'Sci-Fi Score',          'Arulo',              'epic',     150, 'https://assets.mixkit.co/music/464/464.mp3',   '#D500F9', '🛸', 16, true),
  ('mk-399',  'Billy the Kid',         'Arulo',              'trending', 135, 'https://assets.mixkit.co/music/399/399.mp3',   '#FF3D00', '🤠', 17, true),
  ('mk-370',  'Sparta',                'Arulo',              'epic',     140, 'https://assets.mixkit.co/music/370/370.mp3',   '#FF6D00', '⚔️', 18, true),
  ('mk-791',  'Cupcakes',              'Mixkit',             'pop',      125, 'https://assets.mixkit.co/music/791/791.mp3',   '#FF77E9', '🧁', 19, true),
  ('mk-813',  'It''s April',           'Mixkit',             'chill',    145, 'https://assets.mixkit.co/music/813/813.mp3',   '#81C784', '🌸', 20, true),
  ('mk-51',   'Sports Highlights',     'Mixkit',             'energy',   130, 'https://assets.mixkit.co/music/51/51.mp3',     '#FFAB00', '🏆', 21, true),
  ('mk-871',  'Fright Night',          'Michael Ramir C.',   'epic',     150, 'https://assets.mixkit.co/music/871/871.mp3',   '#7E57C2', '🦇', 22, true),
  ('mk-892',  'Vampires in the City',  'Michael Ramir C.',   'dance',    155, 'https://assets.mixkit.co/music/892/892.mp3',   '#EC407A', '🌃', 23, true),
  ('mk-686',  'Drum March',            'Grigoriy Nuzhny',    'energy',   135, 'https://assets.mixkit.co/music/686/686.mp3',   '#FF7043', '📣', 24, true)
on conflict (id) do update set
  title = excluded.title,
  artist = excluded.artist,
  category = excluded.category,
  duration = excluded.duration,
  url = excluded.url,
  color = excluded.color,
  emoji = excluded.emoji,
  sort_order = excluded.sort_order,
  active = excluded.active,
  updated_at = now();

-- Empurra SoundHelix para depois das Mixkit (mantém no catálogo)
update public.sounds
set sort_order = 100 + (regexp_replace(id, '^sh-', '')::int),
    updated_at = now()
where id like 'sh-%';

"""Editable SVG fallback. UI remains text and named vector groups; no game code."""
from pathlib import Path
import base64
import html

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
def data(path, mime):
    return f'data:{mime};base64,' + base64.b64encode((ROOT / path).read_bytes()).decode()
FONT = data('public/art/pixel-v6/fonts/Tiny5-Regular.ttf', 'font/ttf')
CITY = data('public/art/city-v2/day-backdrop.png', 'image/png')
HERO = data('docs/qa/redesign-2026-11-24/before-menu.jpg', 'image/jpeg')
PAPER, DARK, ROW, MUTED, YELLOW = '#eee9ca', '#09151f', '#162633', '#c2cbd0', '#ffda41'
def rect(x,y,w,h,fill=ROW,stroke=None):
    return f'<rect x="{x}" y="{y}" width="{w}" height="{h}" fill="{fill}"' + (f' stroke="{stroke}" stroke-width="2"' if stroke else '') + '/>'
def text(x,y,value,size=24,fill=PAPER,anchor='start'):
    return f'<text x="{x}" y="{y}" font-size="{size}" fill="{fill}" text-anchor="{anchor}">{html.escape(value)}</text>'
def group(name,body): return f'<g id="{name}"><title>{name}</title>{body}</g>'
def button(x,y,w,label,target=None,primary=False,h=48):
    body = rect(x,y,w,h,PAPER if primary else ROW,'#526875') + text(x+w/2,y+h/2+8,label,24,DARK if primary else PAPER,'middle')
    return group('button-'+str(x)+'-'+str(y), f'<a href="{target}">{body}</a>' if target else body)
def base(title,body,w=1280,h=720,background=CITY):
    return f'''<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="{w}" height="{h}" viewBox="0 0 {w} {h}">
<title>{html.escape(title)}</title><desc>Editable local SVG fallback, 24 November 2026. Native Figma delivery blocked. Text remains live; artwork is raster.</desc>
<defs><style>@font-face{{font-family:Tiny5;src:url('{FONT}')}}text{{font-family:Tiny5,monospace}}image{{image-rendering:pixelated}}a:focus{{outline:3px solid {YELLOW}}}</style><clipPath id="hero-clip"><rect x="32" y="375" width="470" height="210"/></clipPath></defs>
{group('artwork-city-backplate',rect(0,0,w,h,DARK)+f'<image href="{background}" width="{w}" height="{h}" preserveAspectRatio="xMidYMid slice"/>'+rect(0,0,w,h,'#09151f99'))}
{body}</svg>'''
def hero(): return group('rider-reference-raster',f'<image href="{HERO}" width="1280" height="720" clip-path="url(#hero-clip)"/>')
def mast(title,back=None):
    return group('header',text(32,68,'MAD BIKE',64)+text(32,112,title,36)+(button(1090,24,158,'НАЗАД',back) if back else ''))
def selector(future=False):
    left, width = 190, 900
    body = group('header',text(left,50,'MAD BIKE',38)+button(995,16,95,'Меню'))
    if future: body+=button(852,16,130,'Режимы','04-future-modes.svg')
    body+=group('catalogue-heading',rect(left,76,width,60,DARK)+text(left+8,116,'Трассы',31)+text(886,112,'Номера',21,MUTED)+button(960,80,130,'01–10 ⌄'))
    body+=group('columns',rect(left,136,width,44,'#263e4d')+text(202,166,'Трасса',18,MUTED)+text(655,166,'Лидер',18,MUTED)+text(1064,166,'Моё время',18,MUTED,'end'))
    for i,name in enumerate(['Введение','Коротыш','Склон','Хруст','Кочки','Глубина','Обрыв','Яма','Оригинал','Смекалка']):
        y=180+i*51
        row=rect(left,y,width,51,'#101f2c')+rect(left,y+50,width,1,'#354856')+text(202,y+31,f'{i+1:02}',19,YELLOW)+text(239,y+31,name,22)+text(1078,y+31,'›',20,YELLOW)
        if i==0:
            row+=text(655,y+20,'SilverBear823',19)+text(655,y+42,'00:08.94',19,YELLOW)
        else:
            row+=text(655,y+31,'—',20,MUTED)
        row+=text(1060,y+31,'00:09.42' if i==0 else '—',20,PAPER,'end')
        body+=group(f'course-{i+1:02}', f'<a href="03-ranking.svg">{row}</a>' if i==0 else row)
    return base('Campaign course catalogue',body,background=data('src/scenery/forest-sky.webp','image/webp'))
def finish():
    body=group('result-panel',rect(340,54,600,612,ROW,'#8194a0')+text(640,104,'Трасса 01 / 100 · Введение',26,YELLOW,'middle')+text(640,155,'Финиш!',42,PAPER,'middle')+text(640,202,'Время заезда',24,PAPER,'middle')+text(640,253,'00:09.42',52,PAPER,'middle')+rect(366,274,548,52,DARK)+text(500,309,'Личный рекорд',22)+text(872,310,'00:09.42',30,PAPER,'end'))
    body+=group('rider-illustration',f'<g transform="translate(500 146) scale(.52)">{hero()}</g>')
    body+=group('result-actions',button(366,468,548,'ДАЛЬШЕ','01-selector.svg',True)+button(366,528,548,'ТОП-10','08-ranking-from-finish.svg')+button(366,588,268,'ЕЩЁ РАЗ','02-finish.svg')+button(646,588,268,'ТРАССЫ','01-selector.svg'))
    return base('Current finish result',body)
def ranking(from_finish=False):
    back = button(190,16,230 if from_finish else 150,'← Результат заезда' if from_finish else '← Все трассы','02-finish.svg' if from_finish else '01-selector.svg')
    body=group('navigation',back)+group('course-picker',rect(190,76,900,61,'#263e4d','#526875')+text(204,115,'Трасса 01 · Введение',32)+text(1074,113,'⌄',24,PAPER,'end'))
    body+=group('personal-record',rect(190,149,900,80)+rect(190,149,3,80,YELLOW)+text(204,177,'Личный рекорд',19,MUTED)+text(204,210,'00:09.42',26)+button(894,163,182,'НА СТАРТ · 01','02-finish.svg',True))
    body+=group('ranking-header',text(190,269,'Топ-10',26)+text(1090,267,'Подтверждённые заезды',18,MUTED,'end')+text(204,306,'Место / Гонщик',19,MUTED)+text(1075,306,'Время',19,MUTED,'end'))
    for i,(name,time) in enumerate([('SilverBear823','00:08.94'),('QA Mad Bike','00:08.95'),('MossOwl451','00:08.95'),('MossOwl911','00:08.95'),('CopperPuma321','00:09.16')]):
        y=318+i*51
        body+=group(f'rank-{i+1}',rect(190,y,900,51)+rect(190,y+50,900,1,'#354856')+text(204,y+32,f'{i+1:02}',22,YELLOW)+text(248,y+32,name,22)+text(1075,y+32,time,23,PAPER,'end'))
    return base('Per-course standings',body)
def modes(phone=False):
    if phone:
        body=group('header',text(20,70,'MAD BIKE',56)+text(20,118,'Выбор режима',32))
        body+=group('campaign-mode',rect(20,156,350,270,ROW,'#8194a0')+rect(20,156,4,270,YELLOW)+text(40,199,'КАМПАНИЯ',34)+text(40,239,'100 трасс · 10 глав',24,MUTED)+text(40,279,'Пройдено 1 / 100',24)+button(40,348,310,'ВЫБРАТЬ','05-future-campaign.svg',True))
        body+=group('second-mode',rect(20,450,350,250,ROW,'#526875')+text(40,493,'ВТОРОЙ РЕЖИМ',32)+text(40,533,'Название уточняется',24,MUTED)+button(40,622,310,'ВЫБРАТЬ','06-future-second-mode.svg'))
        return base('Future mode selection — phone, not in current build',body,390,844)
    body=mast('Выбор режима')
    body+=group('campaign-mode',rect(64,178,560,418,ROW,'#8194a0')+rect(64,178,4,418,YELLOW)+text(96,234,'КАМПАНИЯ',44)+text(96,280,'100 трасс · 10 глав',28,MUTED)+text(96,350,'Пройдено 1 / 100',28)+text(96,390,'Следующая: 02 · Коротыш',26)+button(96,508,496,'ВЫБРАТЬ','05-future-campaign.svg',True))
    body+=group('second-mode',rect(656,178,560,418,ROW,'#526875')+text(688,234,'ВТОРОЙ РЕЖИМ',44)+text(688,280,'Название уточняется',28,MUTED)+button(688,508,496,'ВЫБРАТЬ','06-future-second-mode.svg'))
    return base('Future mode selection — not in current build',body)
def second():
    body=mast('Второй режим','04-future-modes.svg')+group('future-scope-placeholder',rect(240,230,800,264,ROW,'#526875')+text(640,290,'МЕСТО ДЛЯ БУДУЩЕГО РЕЖИМА',34,PAPER,'middle')+text(640,338,'Название, правила и экран ещё не определены.',24,MUTED,'middle')+button(430,402,420,'К ВЫБОРУ РЕЖИМА','04-future-modes.svg',True))
    return base('Future second-mode route placeholder; not gameplay',body)
SCREENS=[('01-selector.svg',selector()),('02-finish.svg',finish()),('03-ranking.svg',ranking()),('08-ranking-from-finish.svg',ranking(True)),('04-future-modes.svg',modes()),('05-future-campaign.svg',selector(True)),('06-future-second-mode.svg',second()),('07-future-modes-phone.svg',modes(True))]
for name,source in SCREENS: (HERE/name).write_text(source)
print(f'Wrote {len(SCREENS)} SVG screens with editable text and named groups.')

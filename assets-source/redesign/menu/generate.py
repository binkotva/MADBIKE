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
def base(title,body,w=1280,h=720):
    return f'''<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="{w}" height="{h}" viewBox="0 0 {w} {h}">
<title>{html.escape(title)}</title><desc>Editable local SVG fallback, 24 November 2026. Native Figma delivery blocked. Text remains live; artwork is raster.</desc>
<defs><style>@font-face{{font-family:Tiny5;src:url('{FONT}')}}text{{font-family:Tiny5,monospace}}image{{image-rendering:pixelated}}a:focus{{outline:3px solid {YELLOW}}}</style><clipPath id="hero-clip"><rect x="32" y="375" width="470" height="210"/></clipPath></defs>
{group('artwork-city-backplate',rect(0,0,w,h,DARK)+f'<image href="{CITY}" width="{w}" height="{h}" preserveAspectRatio="xMidYMid slice"/>'+rect(0,0,w,h,'#09151f99'))}
{body}</svg>'''
def hero(): return group('rider-reference-raster',f'<image href="{HERO}" width="1280" height="720" clip-path="url(#hero-clip)"/>')
def mast(title,back=None):
    return group('header',text(32,68,'MAD BIKE',64)+text(32,112,title,36)+(button(1090,24,158,'НАЗАД',back) if back else ''))
def selector(future=False):
    body=group('brand',text(32,108,'MAD BIKE',86)+text(32,160,'100 трасс. Держи равновесие.',28,YELLOW))+hero()
    body+=group('identity',rect(32,602,470,66)+rect(32,602,3,66,YELLOW)+text(46,626,'Имя в рейтинге',18,MUTED)+text(46,651,'NeonCrow120',26)+text(480,626,'Пройдено',18,MUTED,'end')+text(480,651,'1 / 100',24,PAPER,'end'))
    body+=group('course-header',text(536,63,'Выбор трассы',42)+(button(1082,20,166,'РЕЖИМЫ','04-future-modes.svg') if future else '')+button(536,88,48,'‹')+button(594,88,596,'ТРАССЫ 01–10',primary=True)+button(1200,88,48,'›')+text(548,168,'Трасса',20,MUTED)+text(1236,168,'Лучшее время',20,MUTED,'end'))
    rows=''
    for i,name in enumerate(['Введение','Коротыш','Склон','Хруст','Кочки','Глубина']):
        y=178+i*64
        row=rect(536,y,712,64,'#5a7081' if i==1 else ROW)+rect(536,y+63,712,1,'#2e4050')+text(548,y+39,f'{i+1:02}',22,YELLOW)+text(586,y+39,name,26)+text(1236,y+39,'00:24.92' if i==0 else '—',24,PAPER,'end')
        if i==1: row+=rect(536,y,3,64,YELLOW)
        rows+=group(f'course-{i+1:02}',f'<a href="02-finish.svg">{row}</a>')
    body+=group('course-list-visible-window',rows)
    body+=group('footer',button(536,594,232,'ТОП-10','03-ranking.svg')+button(776,594,232,'РЕКОРДЫ','03-ranking.svg')+button(1016,594,232,'СКИНЫ')+text(536,676,'Управление',20)+text(1248,676,'Музыка · Авторы и лицензии',20,PAPER,'end'))
    return base('Future campaign selector with mode return' if future else 'Current course selector',body)
def finish():
    body=group('result-panel',rect(340,54,600,612,ROW,'#8194a0')+text(640,104,'Трасса 01 / 100 · Введение',26,YELLOW,'middle')+text(640,155,'Финиш!',42,PAPER,'middle')+text(640,202,'Время заезда',24,PAPER,'middle')+text(640,253,'01:12.99',52,PAPER,'middle')+rect(366,274,548,52,DARK)+text(500,309,'Лучшее на трассе',22)+text(872,310,'00:24.92',30,PAPER,'end'))
    body+=group('rider-illustration',f'<g transform="translate(500 146) scale(.52)">{hero()}</g>')
    body+=group('result-actions',button(366,468,548,'ДАЛЬШЕ','01-selector.svg',True)+button(366,528,548,'ТОП-10 ТРАССЫ','03-ranking.svg')+button(366,588,268,'ЕЩЁ РАЗ','02-finish.svg')+button(646,588,268,'ТРАССЫ','01-selector.svg'))
    return base('Current finish result',body)
def ranking():
    body=mast('Таблица рекордов','02-finish.svg')
    body+=group('rider-and-course',rect(32,142,396,394,ROW,'#405767')+text(54,174,'Имя в рейтинге',18,MUTED)+text(54,206,'NeonCrow120',30)+text(54,242,'Это имя увидят другие гонщики.',20,MUTED)+text(54,267,'Нажми на него, чтобы изменить.',20,MUTED)+text(54,308,'Трасса',20,MUTED)+button(54,322,352,'01 · Введение')+text(54,401,'Мой рекорд',20,MUTED)+text(406,401,'00:24.92',30,PAPER,'end')+button(54,428,352,'НА СТАРТ','02-finish.svg',True)+button(54,484,352,'СЛЕДУЮЩАЯ ТРАССА','01-selector.svg'))
    body+=group('ranking-header',button(464,142,388,'ТОП-10 ТРАССЫ',primary=True)+button(860,142,388,'МОИ РЕКОРДЫ')+rect(464,206,784,52)+rect(464,206,3,52,YELLOW)+text(480,241,'01 · Введение',28)+text(480,286,'Место / Гонщик',20,MUTED)+text(1232,286,'Время',20,MUTED,'end'))
    rows=''
    for i,(name,time) in enumerate([('SilverBear823','00:08.94'),('QA Mad Bike','00:08.95'),('MossOwl451','00:08.95'),('MossOwl911','00:08.95'),('CopperPuma321','00:09.16')]):
        y=302+i*52
        rows+=group(f'rank-{i+1}',rect(464,y,784,52)+rect(464,y+51,784,1,'#2e4050')+text(480,y+34,f'{i+1:02}',22,YELLOW)+text(528,y+34,name,24)+text(1232,y+34,time,24,PAPER,'end'))
    body+=group('top-ten-visible-window',rows)+group('ranking-footer',rect(464,562,784,64)+button(1060,570,172,'ОБНОВИТЬ'))
    return base('Current same-course ranking; return to retained result',body)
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
SCREENS=[('01-selector.svg',selector()),('02-finish.svg',finish()),('03-ranking.svg',ranking()),('04-future-modes.svg',modes()),('05-future-campaign.svg',selector(True)),('06-future-second-mode.svg',second()),('07-future-modes-phone.svg',modes(True))]
for name,source in SCREENS: (HERE/name).write_text(source)
print(f'Wrote {len(SCREENS)} SVG screens with editable text and named groups.')

-- Each plane is an uncut painting. The camera pans within its native borders.
local root='assets-source/redesign/'
local names={'canyon','alpine','coast','quarry','volcanic','autumn','glacier','dawn'}
local pc=app.pixelColor
for _,name in ipairs(names) do for _,part in ipairs({'background','near'}) do
 if not app.params.plane or app.params.plane==name..'-'..part then
  local original=app.open('public/art/pixel-v6/environments/'..name..'-'..part..'.png')
  original.layers[1].name='Continuous '..part..' panorama'
  original:saveAs(root..'environments/'..name..'-'..part..'.aseprite')
  original:close()
 end
end end
if app.params.plane or app.params.panoramas then return end
-- Discrete sprite cycles are deliberately sparse and belong behind the rideable edge.
for index,name in ipairs(names) do
 local s=Sprite(64,64,ColorMode.RGB);local l=s.layers[1];l.name=name..' ambient cycle'
 for f=1,16 do
  if f>1 then s:newEmptyFrame() end
  s.frames[f].duration=.1
  local im=Image(64,64,ColorMode.RGB)
  local function px(x,y,r,g,b,a) im:drawPixel(math.floor(x)%64,math.floor(y)%64,pc.rgba(r,g,b,a or 255)) end
  for p=1,(name=='alpine' and 7 or name=='coast' and 4 or 3) do
   local x=(p*19+index*7)%64;local y=(p*29+index*11)%64
   local phase=(f-1+p*3)%16
   if name=='coast' then
    local length=2+math.floor(4*math.sin(math.pi*phase/16))
    for dx=-length,length do px(x+dx+phase/4,y,182,226,231,85+math.floor(80*math.sin(math.pi*phase/16))) end
    px(x+2+phase/4,y+2,113,181,199,100)
   elseif name=='glacier' then
    local alpha=math.floor(180*math.sin(math.pi*phase/16))
    px(x,y,226,249,255,alpha)
    if phase>5 and phase<11 then px(x-1,y,173,224,244,alpha);px(x+1,y,173,224,244,alpha);px(x,y-1,173,224,244,alpha);px(x,y+1,173,224,244,alpha) end
   elseif name=='autumn' then
    x=x+math.sin(phase/16*math.pi*2)*3;y=y+phase*4
    px(x,y,207,127,34,220);px(x+1,y,232,169,58,220)
    if phase%8<4 then px(x,y+1,156,78,29,210) else px(x-1,y-1,183,94,30,200) end
   elseif name=='volcanic' then
    y=y-phase*4;local alpha=100+math.floor(70*math.sin(math.pi*phase/16))
    px(x+math.sin(phase*.4)*2,y,185,100,65,alpha);px(x,y+1,127,112,109,100)
   elseif name=='alpine' then
    px(x+math.sin(phase*.4)*2,y+phase*4,226,238,244,190)
    if p%3==0 then px(x+1+math.sin(phase*.4)*2,y+phase*4,194,215,230,110) end
   elseif name=='dawn' then
    -- Small gold motes over the valley, unlike the cold alpine flakes.
    px(x+phase*4,y+math.sin(phase*.4)*2,247,196,134,70+math.floor(65*math.sin(math.pi*phase/16)))
   else
    px(x+phase*4,y+math.sin(phase*.4+p)*3,name=='canyon' and 220 or 167,name=='canyon' and 169 or 162,name=='canyon' and 102 or 143,95)
   end
  end
  s:newCel(l,f,im,Point(0,0))
 end
 local tag=s:newTag(1,16);tag.name=name..' quiet loop'
 s:saveAs(root..'environments/'..name..'-motion.aseprite');s:close()
end

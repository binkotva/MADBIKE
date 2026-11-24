for _,name in ipairs({'forest','canyon','alpine','coast','quarry','volcanic','autumn','glacier','dawn'}) do
 local s=app.open('assets-source/redesign/cutaway/'..name..'.aseprite')
 assert(s.width==512 and s.height==24 and #s.layers==4 and #s.frames==1)
 for _,l in ipairs(s.layers) do assert(l:cel(1)) end
 local im=Image(s.spec);im:drawSprite(s,1)
 local colors={};local pc=app.pixelColor
 for y=0,23 do for x=0,511 do
  local c=im:getPixel(x,y);assert(pc.rgbaA(c)==255);colors[c]=true
  if y>=20 then assert(c==im:getPixel(0,23),'body must be flat below the shallow detail band') end
 end end
 local count=0;for _ in pairs(colors) do count=count+1 end
 assert(count==8,'all eight authored palette colors must be present')
 for _,row in ipairs({1,7}) do
  local seen={};for x=0,511 do seen[im:getPixel(x,row)]=true end
  local n=0;for _ in pairs(seen) do n=n+1 end
  assert(n>1,'highlight and soil rows must contain authored clusters')
 end
 -- A uniform bright row recreated the rejected metallic piping. Require
 -- actual material breaks and differently sized hanging groups in the cap.
 local cap=s.layers[4]:cel(1).image
 local depths={}
 for y=1,6 do
  local filled=0;local tones={}
  for x=0,511 do
   local c=cap:getPixel(x,y)
   if pc.rgbaA(c)>0 then filled=filled+1;tones[c]=true end
  end
  local n=0;for _ in pairs(tones) do n=n+1 end
  assert(filled>0 and filled<512,'material cap must have broken coverage')
  if y<=4 then assert(n>1,'material cap must vary in tone') end
 end
 for x=0,511 do
  local depth=0
  for y=1,9 do if pc.rgbaA(cap:getPixel(x,y))>0 then depth=y end end
  depths[depth]=true
 end
 local depthCount=0;for _ in pairs(depths) do depthCount=depthCount+1 end
 assert(depthCount>=4,'surface clusters need variable hanging depth')
 s.layers[1].isVisible=false
 s:saveCopyAs('assets-source/redesign/exports/terrain/'..name..'.png');s:close()
 local p=app.open('assets-source/redesign/exports/terrain/'..name..'.png')
 app.command.ColorQuantization{ui=false,withAlpha=true,maxColors=8,algorithm='octree'}
 app.command.ChangePixelFormat{ui=false,format='indexed',rgbmap='octree',fitCriteria='rgb'}
 local exported=Image(512,24,ColorMode.RGB);exported:drawSprite(p,1)
 for x=0,511 do
  assert(pc.rgbaA(exported:getPixel(x,0))==255,'contact row stays continuous')
  for y=20,23 do assert(pc.rgbaA(exported:getPixel(x,y))==0,'deep terrain is renderer backing only') end
 end
 p:saveAs('assets-source/redesign/exports/terrain/'..name..'.png')
 p:saveCopyAs('src/scenery/redesign/terrain/'..name..'.png');p:close()
 print(name..': reopened native, 8-color transparent cluster strip with solid renderer backing')
end

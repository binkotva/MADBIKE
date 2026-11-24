for _,name in ipairs({'forest','canyon','alpine','coast','quarry','volcanic','autumn','glacier','dawn'}) do
 local s=app.open('assets-source/redesign/terrain/'..name..'.aseprite')
 assert(s.width==1536 and s.height==768 and #s.layers==4 and #s.frames==1)
 for _,l in ipairs(s.layers) do assert(l:cel(1)) end
 local image=Image(s.spec);image:drawSprite(s,1)
 for y=0,s.height-1 do for x=0,s.width-1 do assert(app.pixelColor.rgbaA(image:getPixel(x,y))==255) end end
 s:saveCopyAs('assets-source/redesign/exports/terrain/'..name..'.png')
 s:close()
 -- Optimize only the delivery PNG; the four-layer RGB master remains intact.
 local delivery=app.open('assets-source/redesign/exports/terrain/'..name..'.png')
 app.command.ColorQuantization{ui=false,withAlpha=false,maxColors=256,algorithm='octree'}
 app.command.ChangePixelFormat{ui=false,format='indexed',rgbmap='octree',fitCriteria='rgb'}
 local quantized=Image(delivery.width,delivery.height,ColorMode.RGB);quantized:drawSprite(delivery,1)
 local errorSum=0;local pc=app.pixelColor
 for y=0,delivery.height-1 do for x=0,delivery.width-1 do
  local a=image:getPixel(x,y);local b=quantized:getPixel(x,y)
  assert(pc.rgbaA(b)==255,'indexed delivery must remain opaque')
  errorSum=errorSum+math.abs(pc.rgbaR(a)-pc.rgbaR(b))+math.abs(pc.rgbaG(a)-pc.rgbaG(b))+math.abs(pc.rgbaB(a)-pc.rgbaB(b))
 end end
 local mean=errorSum/(delivery.width*delivery.height*3)
 assert(mean<4,'palette error exceeds delivery tolerance')
 delivery:saveAs('assets-source/redesign/exports/terrain/'..name..'.png')
 delivery:saveCopyAs('src/scenery/redesign/terrain/'..name..'.png')
 print(name..': 4 editable RGB layers, opaque indexed PNG, mean channel error '..string.format('%.3f',mean))
 delivery:close()
end

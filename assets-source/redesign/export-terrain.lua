for _,name in ipairs({'forest','canyon','alpine','coast','quarry','volcanic','autumn','glacier','dawn'}) do
 local s=app.open('assets-source/redesign/terrain/'..name..'.aseprite')
 assert(s.width==1536 and s.height==768 and #s.layers==4 and #s.frames==1)
 for _,l in ipairs(s.layers) do assert(l:cel(1)) end
 local image=Image(s.spec);image:drawSprite(s,1)
 for y=0,s.height-1 do for x=0,s.width-1 do assert(app.pixelColor.rgbaA(image:getPixel(x,y))==255) end end
 s:saveCopyAs('assets-source/redesign/exports/terrain/'..name..'.png')
 print(name..': 4 editable layers, fully opaque export')
 s:close()
end

-- Reopen the native source, check the contact and alpha contracts before
-- exporting. The opaque body can be palette-compressed without alpha repair.
local root='assets-source/road-living/'
local runtime='src/scenery/road-living/'
for _,name in ipairs({'forest','canyon','coast','quarry','volcanic','autumn','city','dawn'}) do if not app.params.theme or app.params.theme==name then
  for _,part in ipairs({'body','ledge'}) do
    local key=name..'-'..part
    local s=app.open(root..key..'.aseprite')
    local body=part=='body'
    assert(s.width==(body and name=='coast' and 1536 or 768) and s.height==(body and (name=='city' and 320 or 960) or 128))
    local expectedLayers=body and (name=='city' and 2 or 3) or 4
    assert(#s.layers==expectedLayers and #s.frames==1,key)
    local flat=Image(s.spec)
    flat:drawSprite(s,1)
    for x=0,s.width-1 do
      assert(app.pixelColor.rgbaA(flat:getPixel(x,12))==255,key..' lost wheel contact')
      if not body then assert(app.pixelColor.rgbaA(flat:getPixel(x,127))==0) end
    end
    if body then
      for it in flat:pixels() do assert(app.pixelColor.rgbaA(it())==255) end
      app.command.FlattenLayers()
      app.command.ColorQuantization{ui=false,withAlpha=false,maxColors=256,algorithm='octree'}
      app.command.ChangePixelFormat{ui=false,format='indexed',rgbmap='octree',fitCriteria='rgba'}
    end
    s:saveCopyAs(runtime..key..'.png')
    s:close()
    print(key,'verified native layers and contact, exported')
  end
end end

-- Reopen the native source, check the contact and alpha contracts before
-- exporting. The opaque body can be palette-compressed without alpha repair.
local root='assets-source/road-living/'
local runtime='src/scenery/road-living/'
-- Dimensions and editable planes of the two parts in the saved masters.
-- The pad under the tire remains at row 12, regardless of rock wall height.
local formats={
  forest={768,960,3,768,4}, canyon={1536,960,4,1536,5},
  coast={1536,960,4,1536,5}, quarry={1536,960,4,1536,5},
  volcanic={1536,640,2,768,5}, autumn={1536,960,4,1536,5},
  city={768,320,2,768,5}, glacier={1536,640,3,768,4},
  dawn={1536,640,2,768,5}
}
for name,format in pairs(formats) do if not app.params.theme or app.params.theme==name then
  for _,part in ipairs({'body','ledge'}) do if not app.params.part or app.params.part==part then
    local key=name..'-'..part
    local s=app.open(root..key..'.aseprite')
    local body=part=='body'
    assert(s.width==(body and format[1] or format[4]) and s.height==(body and format[2] or 128),key)
    assert(#s.layers==(body and format[3] or format[5]) and #s.frames==1,key)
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
  end end
end end

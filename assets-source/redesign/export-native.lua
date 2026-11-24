local root='assets-source/redesign/'
local s=app.open(root..'rider-motion.aseprite')
assert(#s.frames==10 and #s.layers==13 and #s.tags==10)
local data={}
for _,l in ipairs(s.layers) do
 assert(l.isVisible and l.opacity==255 and #l.cels==10)
 if l.name=='torso' then
  for _,c in ipairs(l.cels) do
   local p=json.decode(c.data); assert(p.duration==math.floor(s.frames[c.frame.frameNumber].duration*1000+.5))
   data[p.name]={name=p.name,hipX=p.hipX,hipY=p.hipY,torso=p.torso,head=p.head,duration=p.duration}
  end
 end
end
local file=io.open(root..'exports/rider-motion.json','w'); file:write(json.encode(data)); file:close()
app.command.ExportSpriteSheet{ui=false,type=SpriteSheetType.ROWS,columns=5,textureFilename=root..'exports/rider-poses.png',dataFilename=root..'exports/rider-poses.json',dataFormat=SpriteSheetDataFormat.JSON_ARRAY,trim=false}
print('REOPEN rider',s.width,s.height,#s.frames,#s.layers,#s.tags)
s:close()
local w=app.open(root..'whitewater-flow.aseprite')
assert(#w.frames==16 and #w.layers==3)
app.command.ExportSpriteSheet{ui=false,type=SpriteSheetType.VERTICAL,textureFilename=root..'exports/whitewater.png',dataFilename=root..'exports/whitewater.json',dataFormat=SpriteSheetDataFormat.JSON_ARRAY,trim=false}
print('REOPEN water',w.width,w.height,#w.frames,#w.layers,#w.tags)
w:close()

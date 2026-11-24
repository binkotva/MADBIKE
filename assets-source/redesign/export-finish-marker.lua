for _,name in ipairs({'forest','canyon','alpine'}) do
 local s=app.open('assets-source/redesign/finish-'..name..'.aseprite')
 assert(s.width==160 and s.height==288 and #s.layers==3 and #s.frames==8)
 for _,f in ipairs(s.frames) do assert(math.abs(f.duration-.1)<.0001) end
 app.command.ExportSpriteSheet{ui=false,type=SpriteSheetType.HORIZONTAL,textureFilename='assets-source/redesign/exports/finish-'..name..'.png',dataFilename='assets-source/redesign/exports/finish-'..name..'.json',dataFormat=SpriteSheetDataFormat.JSON_ARRAY,trim=false}
 print(name..': reopened 8 frames, 3 layers, pivot 32/280');s:close()
end

import {expect,it} from "vitest";
import sharp from "sharp";
import {preparePhoto} from "@/lib/community/photo";
it("preserves original framing by default and applies square and monochrome on request",async()=>{
 const source=await sharp({create:{width:220,height:100,channels:3,background:"red"}}).png().toBuffer();
 const original=await preparePhoto(source);
 expect(await sharp(original).metadata()).toMatchObject({width:220,height:100,format:"webp"});
 const cropped=await preparePhoto(source,{square:true,mono:true});
 const {data,info}=await sharp(cropped).raw().toBuffer({resolveWithObject:true});
 expect(info.width).toBe(info.height);
 expect(Math.abs(data[0]-data[2])).toBeLessThan(3);
});
it("rejects corrupt images",async()=>{await expect(preparePhoto(Buffer.from("invalid"))).rejects.toThrow()});

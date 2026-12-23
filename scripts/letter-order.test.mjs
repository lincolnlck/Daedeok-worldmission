import test from "node:test";
import assert from "node:assert/strict";
import { orderLetters } from "../app/lib/letterOrder.ts";

const file = (name, date = "2026-12-15") => ({
  name, fileId: name, url: "", createdAtMs: Date.parse(date),
});
const ordered = files => orderLetters(files).flatMap(group => group.pages);

test("same upload date, repeated page numbers", () => {
  const files = [12,7,5].flatMap(m => [1,2,3,4].map(n => file(m+"월_"+n+".jpg")));
  assert.deepEqual(ordered([...files].reverse()), files);
});
test("page before embedded image number", () => {
  const files = [4,6,3].flatMap((size,i) => Array.from({length:size},(_,n)=>
    file("261004인도사랑_2026년10월호_페이지_"+(i+1)+"_이미지_000"+(n+1)+".jpg")));
  assert.deepEqual(ordered([...files].reverse()), files);
});
test("year boundary and older issue re-uploaded later", () => {
  const files = [file("2026년 1월_01.jpg","2026-01-13"),file("202512 기도편지_01.jpg")];
  assert.deepEqual(ordered([...files].reverse()), files);
});
test("unknown month uses creation date and numeric order", () => {
  const files = [file("B_2.png"),file("B_10.png"),file("A_1.png","2026-07-01")];
  assert.deepEqual(ordered([...files].reverse()), files);
});

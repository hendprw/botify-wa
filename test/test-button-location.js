import assert from "node:assert/strict";
import { proto } from "../vendor/core/lib/index.js";
import { generateWAMessageContent } from "../vendor/core/lib/Utils/messages.js";

console.log("🧪 Testing buttonLocation and WAProto ButtonsMessage...\n");

// 1. Test generateWAMessageContent with buttonLocation
{
  const thumbBuf = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]); // JPEG header

  const content = {
    buttonLocation: {
      text: "Kantor kami",
      footer: "Raiden",
      title: "Kantor Pusat",
      address: "Jl. Contoh No. 1",
      thumbnail: thumbBuf,
      buttons: [
        { id: "rute", text: "Rute" },
        { id: "menu", text: "Menu", type: "single_select", params: { title: "Menu", sections: [] } },
      ],
    },
  };

  const generated = await generateWAMessageContent(content, {});
  assert.ok(generated.buttonsMessage, "buttonsMessage must be present");
  const bm = generated.buttonsMessage;

  assert.equal(bm.contentText, "Kantor kami");
  assert.equal(bm.footerText, "Raiden");
  assert.equal(bm.headerType, 6); // HeaderType.LOCATION

  assert.ok(bm.locationMessage, "locationMessage must be present");
  assert.equal(bm.locationMessage.name, "Kantor Pusat");
  assert.equal(bm.locationMessage.address, "Jl. Contoh No. 1");
  assert.ok(bm.locationMessage.jpegThumbnail, "jpegThumbnail must be present");

  assert.equal(bm.buttons.length, 2);
  assert.equal(bm.buttons[0].buttonId, "rute");
  assert.equal(bm.buttons[0].buttonText.displayText, "Rute");

  assert.equal(bm.buttons[1].buttonId, "menu");
  assert.equal(bm.buttons[1].buttonText.displayText, "Menu");
  assert.ok(bm.buttons[1].nativeFlowInfo, "nativeFlowInfo must be present on single_select");
  assert.equal(bm.buttons[1].nativeFlowInfo.name, "single_select");
  assert.equal(bm.buttons[1].nativeFlowInfo.paramsJson, JSON.stringify({ title: "Menu", sections: [] }));

  console.log("  ✔ generateWAMessageContent(buttonLocation) generated buttonsMessage correctly.");

  // 2. Test Protobuf binary encoding and decoding (WAProto wire compatibility)
  const protoMsg = proto.Message.fromObject(generated);
  const encoded = proto.Message.encode(protoMsg).finish();
  assert.ok(encoded.length > 0, "Protobuf binary wire format encoded successfully");

  const decoded = proto.Message.decode(encoded);
  assert.ok(decoded.buttonsMessage, "Decoded message must contain buttonsMessage");
  assert.equal(decoded.buttonsMessage.headerType, 6);
  assert.equal(decoded.buttonsMessage.locationMessage.name, "Kantor Pusat");
  assert.equal(decoded.buttonsMessage.buttons[0].buttonId, "rute");
  assert.equal(decoded.buttonsMessage.buttons[1].nativeFlowInfo.name, "single_select");

  console.log(`  ✔ WAProto encoded (${encoded.length} bytes) and decoded with 100% fidelity.`);
}

console.log("\n🎉 buttonLocation test PASSED successfully! 🚀");

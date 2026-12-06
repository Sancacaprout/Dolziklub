import assert from "node:assert/strict";
import test from "node:test";
import { existsSync } from "node:fs";
import { emailKeys, emailTypes, iconPath } from "../src/lib/club-email/catalog";
import { renderAdminPasswordRecovery, renderClubMail, renderConfirmation, renderPasswordRecovery } from "../src/lib/club-email/templates";
import { sendBrevo } from "../src/lib/club-email/brevo";
import { notificationHref, notificationPresentation } from "../src/lib/internal-notifications";

test("all twelve templates have working local icons, escaped HTML and a text alternative", () => {
  assert.equal(emailKeys.length,12);
  for(const type of emailKeys){
    const mail=renderClubMail("<Mélanie>",[{type,title:"<Album>",artist:"Artiste & moi",href:"/tableur?review=demo",draw:123}]);
    assert.equal(mail.subject,emailTypes[type][0]);
    assert.ok(existsSync(`public${iconPath(emailTypes[type][2])}`));
    assert.match(mail.htmlContent,/Salut &lt;Mélanie&gt;/);
    assert.doesNotMatch(mail.htmlContent,/<Album>|<Mélanie>|<script/i);
    assert.match(mail.textContent,/https:\/\/dolziklub\.vercel\.app\/compte#notifications-email/);
  }
  const code=renderConfirmation("005801");
  assert.match(code.htmlContent,/005801/);
  assert.match(code.textContent,/10 minutes/);
});

test("password recovery alerts point administrators to the protected dashboard", () => {
  for (const needsApproval of [true, false]) {
    const mail = renderAdminPasswordRecovery("<Membre>", needsApproval);
    assert.ok(mail.htmlContent.includes("&lt;Membre&gt;"));
    assert.ok(mail.textContent.includes("https://dolziklub.vercel.app/admin"));
    assert.ok(!mail.htmlContent.includes("/reinitialiser"));
    assert.equal(mail.subject.includes("à valider"), needsApproval);
  }
});

test("email links stay on site and pending actions can be grouped without extra recipients", () => {
  const mail=renderClubMail("Membre",[
    {type:"j1",href:"https://autre.example/tableur",task:"Ton avis",due:"2026-11-30T14:00:00Z"},
    {type:"late",href:"/tableur?proposal=demo",task:"Ta proposition"},
  ],Date.parse("2026-11-30T12:00:00Z"));
  assert.doesNotMatch(mail.htmlContent,/autre\.example/);
  assert.match(mail.textContent,/2 h/);
  assert.match(mail.textContent,/Ta proposition/);
  assert.match(mail.textContent,/proposal=demo/);
});

test("Brevo receives one recipient, has a stable key and never retries ambiguous results blindly", async()=>{
  const config={apiKey:"test",sender:"fake@example.invalid",limit:100};
  const content=renderConfirmation("000001");
  const delivered=await sendBrevo(config,"test@example.invalid",content,"fake-dispatch",async (_request,options)=>{
    const {to,headers}=JSON.parse(String(options?.body));
    assert.equal(to.length,1);
    assert.equal(headers.IdempotencyKey,"fake-dispatch");
    return Response.json({messageId:"provider-test"},{status:201});
  });
  assert.equal(delivered.status,"accepted");
  assert.equal(delivered.provider,"provider-test");
  const rate=await sendBrevo(config,"test@example.invalid",content,"fake",async()=>new Response(null,{status:429,headers:{"Retry-After":"3600"}}));
  assert.deepEqual(rate,{status:"temporary",code:429,retry:3600});
  const ambiguous=await sendBrevo(config,"test@example.invalid",content,"fake",async()=>{throw new Error("timeout");});
  assert.equal(ambiguous.status,"uncertain");
});

test("the security email uses the club logo and a single-use link independent of notification preferences", async () => {
  const link = "https://dolziklub.vercel.app/reinitialiser#code=simulation";
  const mail = renderPasswordRecovery(link);
  assert.match(mail.htmlContent, /dol-ziklub-logo\.png/);
  assert.match(mail.htmlContent, /Réinitialiser mon mot de passe/);
  assert.match(mail.textContent, /usage unique.*15 minutes/);
  assert.doesNotMatch(mail.htmlContent + mail.textContent, /notifications-email/);
  const delivery = await sendBrevo({apiKey:"test",sender:"club@example.invalid",limit:100},
    "member@example.invalid", mail, "recovery-simulation", async (_url, options) => {
      const body = JSON.parse(String(options?.body));
      assert.deepEqual(body.to, [{email:"member@example.invalid"}]);
      assert.ok(body.textContent.includes(link));
      return Response.json({messageId:"simulation"},{status:201});
    });
  assert.equal(delivery.status, "accepted");
});

test("bell mappings use checked assets and fall back without accepting an external link",()=>{
  const known=notificationPresentation("task","Dernier jour · avis à rendre");
  const fallback=notificationPresentation("unknown","Message");
  assert.equal(known.icon,"rappel_avant_fin_tirage");
  assert.equal(fallback.glyph,"•");
  for (const icon of [known.icon,fallback.icon]) assert.ok(existsSync(`public${iconPath(icon)}`));
  assert.equal(notificationHref("//other.example"),"/compte");
  assert.equal(notificationHref("/tableur?proposal=demo"),"/tableur?proposal=demo");
});

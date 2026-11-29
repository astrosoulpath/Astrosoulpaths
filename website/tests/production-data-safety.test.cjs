const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
test('retired provider diagnostics cannot expose sessions or raw errors',()=>{const s=fs.readFileSync('src/app/supabase-test/page.tsx','utf8');assert.match(s,/notFound\(\)/);assert.doesNotMatch(s,/getSession|useEffect|supabase\.auth|error\.message/);});
test('shipping page states pending approval without invented delivery deadlines',()=>{const s=fs.readFileSync('src/app/shipping-policy/page.tsx','utf8');assert.match(s,/require company approval/);assert.match(s,/index: false/);assert.doesNotMatch(s,/within \d+|guaranteed delivery|free shipping/i);});

test('public discovery copy contains no corrupted separator or apostrophe',()=>{const s=fs.readFileSync('src/app/astrologers/page.tsx','utf8');assert.doesNotMatch(s,/\u00c2\u00b7|\u00e2\u20ac/);assert.match(s,/language you are comfortable with/);});

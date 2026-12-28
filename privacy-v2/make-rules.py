import json
R="root.child('syncRoomsV2/'+$code)"
P=R+".child('public')"
S=P+".child('state')"
member=P+".child('players/'+auth.uid).exists()"
host="auth != null && auth.uid === "+P+".child('hostUid').val()"
rounds=[str(i) for i in range(1,7)]
current="("+" || ".join(f"($round === '{i}' && {S}.child('round').val() === {i})" for i in rounds)+")"
past="("+" || ".join(f"($round === '{i}' && {S}.child('round').val() > {i})" for i in rounds)+")"
reveal=f"({past} || ({current} && ({S}.child('phase').val() === 'reveal' || {S}.child('phase').val() === 'end')))"
base=f"auth != null && auth.uid === $uid && {member} && {S}.child('phase').val() === 'answer' && {current} && !data.exists() && newData.exists()"
# Rules newData snapshot parents reflect the post-write complete room. Both sides must exist atomically.
after_room="newData.parent().parent().parent()"
state_transition=" || ".join([
"(data.child('phase').val() === 'lobby' && newData.child('phase').val() === 'answer' && newData.child('round').val() === 1 && newData.child('updatedAt').val() === now)",
"(data.child('phase').val() === 'answer' && newData.child('phase').val() === 'reveal' && newData.child('round').val() === data.child('round').val() && now >= data.child('updatedAt').val() + 40000 && newData.child('updatedAt').val() === now)",
"(data.child('phase').val() === 'reveal' && data.child('round').val() < 6 && newData.child('phase').val() === 'answer' && newData.child('round').val() === data.child('round').val()+1 && newData.child('updatedAt').val() === now)",
"(data.child('phase').val() === 'reveal' && data.child('round').val() === 6 && newData.child('phase').val() === 'end' && newData.child('round').val() === 6 && newData.child('updatedAt').val() === now)"
])
rules={"syncRoomsV2":{".read":False,".write":False,"$code":{
".write": "auth != null && ((!data.exists() && $code.matches(/^[A-HJ-NP-Z2-9]{6}$/) && newData.child('public/hostUid').val() === auth.uid && newData.child('public/players/'+auth.uid).exists() && newData.child('public/state/phase').val() === 'lobby' && newData.child('public/state/round').val() === 0 && !newData.child('answers').exists() && !newData.child('submitted').exists()) || (data.exists() && !newData.exists() && data.child('public/hostUid').val() === auth.uid))",
".validate":"newData.hasChildren(['public'])",
"public":{".read":"auth != null",".validate":"newData.hasChildren(['hostUid','seed','createdAt','players','state'])",
"hostUid":{".validate":"newData.isString() && newData.val() === auth.uid"},
"seed":{".validate":"newData.isNumber() && newData.val() >= 0 && newData.val() < 28 && newData.val() % 1 === 0"},
"createdAt":{".validate":"newData.isNumber() && newData.val() === now"},
"players":{"$uid":{".write":f"auth != null && auth.uid === $uid && {S}.child('phase').val() === 'lobby' && ($uid !== {P}.child('hostUid').val() || newData.exists())",
".validate":"auth.uid === $uid && newData.hasChildren(['name','joinedAt'])","name":{".validate":"newData.isString() && newData.val().length > 0 && newData.val().length <= 16"},"joinedAt":{".validate":"newData.isNumber()"},"$other":{".validate":False}}},
"state":{".write":f"{host} && newData.exists() && ({state_transition})",".validate":"newData.hasChildren(['phase','round','updatedAt']) && (newData.child('phase').val() === 'lobby' || newData.child('phase').val() === 'answer' || newData.child('phase').val() === 'reveal' || newData.child('phase').val() === 'end')","phase":{".validate":"newData.isString()"},"round":{".validate":"newData.isNumber() && newData.val() >= 0 && newData.val() <= 6 && newData.val() % 1 === 0"},"updatedAt":{".validate":"newData.isNumber() && newData.val() === now"},"$other":{".validate":False}},
"$other":{".validate":False}},
"answers":{"$round":{".read":f"auth != null && {member} && {reveal}","$uid":{".read":f"auth != null && auth.uid === $uid && {member}",".write":base,".validate":f"newData.isNumber() && newData.val() >= 0 && newData.val() <= 3 && newData.val() % 1 === 0 && {after_room}.child('submitted/'+$round+'/'+$uid).val() === true"}}},
"submitted":{".read":f"auth != null && {member}","$round":{"$uid":{".write":base,".validate":f"newData.val() === true && {after_room}.child('answers/'+$round+'/'+$uid).isNumber()"}}},
"$other":{".validate":False}
}}}
print(json.dumps({"rules":rules},ensure_ascii=False,indent=2))

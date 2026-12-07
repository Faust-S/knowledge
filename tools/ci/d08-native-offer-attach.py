"""Attach the additional offer qualification to the exact extended native test."""
from pathlib import Path
import sys
path = Path(sys.argv[1])
text = path.read_text(encoding="utf-8")
marker = " if(nativeD05Archive)await phase('SAVED_SOURCE_INDEPENDENT_RESTORE_UI',async()=>{\n"
insertion = """ if(!cooperation)await phase('NATIVE_SAVED_ENTERPRISE_OFFER',async()=>{
  const {qualifySavedEnterpriseOffers}=await import('./.d08-native-saved-offer.mjs');
  const receipt=await qualifySavedEnterpriseOffers({
   page:()=>page,go,click,selectControl,setControl,labelled,text,focusWorkspace,
   readProject,readEvidence:readNativeProjectEvidence,confirmation:withContinuationConfirmation,
   advanceRevision:()=>{expectedRevision++;},workspaceId,projectTitle:title,mark:value=>{step=value;}
  });
  step='UX_NATIVE_OFFER_COLD_RESTART';
  await shut();await open(imported,preview);
  await readProject(workspaceId);
  assert.deepEqual(await readNativeProjectEvidence(workspaceId),receipt,'UX_NATIVE_OFFER_COLD_RESTART_CHANGED');
  console.log('D08_NATIVE_OFFER_REVISIONS='+receipt.history.length);
 });
"""
if text.count(marker) != 1:
    raise SystemExit("D08_NATIVE_OFFER_ORIGINAL_MARKER_MISMATCH")
path.write_text(text.replace(marker, insertion + marker, 1), encoding="utf-8")
print("D08_NATIVE_OFFER_PHASE_ATTACHED=PASS")

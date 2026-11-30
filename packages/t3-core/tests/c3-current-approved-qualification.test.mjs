import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {prepareApprovedCurrentC3Evidence} from '../scripts/prepare-c3-current-approved-qualification.mjs';
import {readCurrentT3C3OwnerDecision,buildCurrentT3C3StageDSubject,buildCurrentT3C3ActivationReceipt} from '../scripts/run-c3-project-process-activation-binding-plan.mjs';
import {T3_040_PROTECTED_ACTIVATION_SUBJECT} from '../src/modules/base/owners/project-process-source-owner.mjs';
const record=JSON.parse(readFileSync(new URL('../docs/C3_T3_040_K036_OWNER_APPROVED_D4_2026_11_30.json',import.meta.url),'utf8'));
const historical=record.activationBindingPlan.receipt.currentT3Subject;
test('candidate.1 observed qualification cannot prepare candidate.2 evidence',()=>{
 assert.throws(()=>prepareApprovedCurrentC3Evidence(),{code:'PROJECT_PROCESS_T3_CURRENT_SUBJECT_MISMATCH'});
 assert.throws(()=>readCurrentT3C3OwnerDecision(historical),{code:'PROJECT_PROCESS_T3_CURRENT_SUBJECT_MISMATCH'});
});
test('current subject cannot inherit the old owner decision or materialized receipt',()=>{
 const subject={...historical,...T3_040_PROTECTED_ACTIVATION_SUBJECT};
 assert.throws(()=>readCurrentT3C3OwnerDecision(subject),{code:'T3_C3_EXACT_OWNER_QUALIFICATION_DECISION_REQUIRED'});
 for(const prepare of [buildCurrentT3C3StageDSubject,buildCurrentT3C3ActivationReceipt])
  assert.throws(()=>prepare({currentT3Subject:historical}),{code:'PROJECT_PROCESS_T3_CURRENT_SUBJECT_MISMATCH'});
});

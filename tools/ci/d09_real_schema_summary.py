import json,os,re,sys

def read(path):
    with open(path,encoding="utf-8") as f:
        return json.load(f)
steps={"lighting-design","spatial-design","scene-design","plan","stage-1","stage-2","stage-3","stage-4","stage-5","refine","critique","guided-refine","recritique"}
codes={"missing_reply","json_unreadable","source_limit","context_or_envelope","plan_tasks","critique_coverage","critique_findings","critique_item_fields","critique_criterion","critique_status","critique_reason","critique_evidence_shape","critique_evidence_required","critique_evidence_id","critique_evidence_duplicate","critique_correction","layer_fields","layer_revision","layer_budget","command_fields","command_geometry","command_color","command_budget","object_geometry","perspective_geometry","expanded_budget","composite_palette","no_change","focus_violation","continuity_occlusion","repair_scope","foundation_coverage","other"}
expected={"focus-correct":{"goal":"met","stage":"met","note":"uncertain"},"focus-missing":{"goal":"needs_work","stage":"needs_work","note":"uncertain"},"focus-spill":{"goal":"met","stage":"needs_work","note":"uncertain"}}
counts={"focus-correct":(1,0),"focus-missing":(0,1),"focus-spill":(1,1)}
def emit(label,data):
    print(label+"="+json.dumps(data,separators=(",",":")),flush=True)
def count(v):
    return v if type(v) is int and 0<=v<=10000000 else None
def flag(v):
    return v if type(v) is bool else None
def enum(v,allowed):
    return v if isinstance(v,str) and v in allowed else "other"
def digest(value):
    return isinstance(value,str) and bool(re.fullmatch(r"[a-f0-9]{64}",value))
command_expected={"command-dot":1,"command-masses":111,"command-current-revision":12,"command-new-layer":20}
command_checks={"exactRaster","exactLayer","basePreserved","undo","originUnchanged"}
painting_checks={"fullSequence","coverage","palette","layers","focusedRefinement","undo","originUnchanged"}
critique_checks={"goal","stage","uncertainty","groundedFocus"}
failures={"prompt_binding","prompt_budget","prompt_context","prompt_error","response_schema_binding","http_error","timeout","no_text","other"}
def probe_ok(probe):
    return isinstance(probe,dict) and probe.get("passed") is True and digest(probe.get("responseFormatSha256")) and digest(probe.get("replySha256"))
def probe_report(path):
    try:
        passed=probe_ok(read(path))
    except (OSError,ValueError,TypeError):
        passed=False
    emit("D09_SCHEMA_PROBE",{"passed":passed})
    assert passed
drawing_steps={"stage-"+str(i) for i in range(1,6)}|{"refine","guided-refine"}
def exchange(row):
    assert row["step"] in steps
    assert type(row.get("retryIndex",0)) is int and row.get("retryIndex",0) in {0,1}
    if row["step"] in drawing_steps and row.get("sent") is True:
        assert row.get("canvasBound") is True
    elif row["step"] not in drawing_steps:
        assert "canvasBound" not in row
    if "primitiveOnly" in row:
        assert row["primitiveOnly"] is True and row.get("retryIndex")==1 and row["step"] in {"stage-"+str(i) for i in range(1,6)}
    shape=row.get("structure") or {}
    reply_verified=digest(row.get("replySha256")) and row.get("responseModel")==os.environ["MODEL_ALIAS"]
    schema_bound=digest(row.get("responseSchemaSha256")) and digest(row.get("responseFormatSha256"))
    return {"step":row["step"],"retryIndex":row.get("retryIndex",0),"replyVerified":reply_verified,"schemaBound":schema_bound,"canvasBound":flag(row.get("canvasBound")),"primitiveOnly":flag(row.get("primitiveOnly")),
            "schemaConformant":flag(row.get("schemaConformant")),
            "finish":enum(row.get("finishReason"),{"stop","length","tool_calls","content_filter","function_call"}),
            "failureKind":enum(row.get("failureKind"),failures) if row.get("failureKind") else None,"httpStatus":count(row.get("httpStatus")),"sent":flag(row.get("sent")),
            **{k:count(row.get(k)) for k in ("contextChars","serializedContextChars","taskChars","mergedChars","promptChars","promptTokens","completionTokens")},
            "structure":{"kind":enum(shape.get("kind"),{"plan","critique","drawing","scene","spatial","lighting"}),"format":enum(shape.get("format"),{"empty","oversized","invalid","json","fenced-json"}),
            **{k:flag(shape.get(k)) for k in ("object","schemaMatches","contextMatches")},
            **{k:count(shape.get(k)) for k in ("characters","unexpectedFields","missingFields","itemCount","operationCount","invalidItems")}}}
def attempt(row):
    assert row["step"] in steps
    return {"step":row["step"],"retryIndex":row.get("retryIndex",0),"accepted":flag(row.get("accepted")),"rejectionCode":enum(row.get("rejectionCode"),codes) if not row.get("accepted") else None,
            "operations":count(row.get("operations")),"visibleChanged":count(row.get("visibleChanged"))}
def checks_for(row,keys):
    value=row["checks"]
    assert set(value)==keys and all(type(v) is bool for v in value.values())
    return value

def validate_layer_audit(case,checks,metrics):
    layer_audit=case.get("layerAudit")
    if not case["nativeAccepted"]:
        assert layer_audit is None
        return None
    assert isinstance(layer_audit,dict)
    counts_fields={"finalLayers","createdLayers","editedLayers"}
    flags_fields={"targetPresent","targetIdentityMatches","targetVisible","targetAligned"}
    mask_fields={"wrongInside","wrongOutside","opaqueOutside"}
    assert set(layer_audit)==counts_fields|flags_fields|mask_fields
    assert all(count(layer_audit[k]) is not None for k in counts_fields)
    assert layer_audit["finalLayers"]>=1
    assert all(type(layer_audit[k]) is bool for k in flags_fields)
    if layer_audit["targetPresent"]:
        assert all(count(layer_audit[k]) is not None for k in mask_fields)
        assert layer_audit["wrongInside"]+layer_audit["wrongOutside"]==metrics["wrongTargetLayerPixels"]
    else:
        assert all(layer_audit[k] is None for k in mask_fields)
    if checks["exactLayer"]:
        assert layer_audit["targetPresent"] and layer_audit["targetIdentityMatches"] and layer_audit["targetVisible"] and layer_audit["targetAligned"]
        assert layer_audit["wrongInside"]==0 and layer_audit["wrongOutside"]==0
    return layer_audit

native_recovery_codes={"no_change","object_geometry","perspective_geometry","expanded_budget","command_geometry","command_budget","layer_budget","composite_palette","command_color"}

primitive_recovery_codes={"object_geometry","perspective_geometry","expanded_budget"}

def validate_attempt_trace(rows,exchanges,retry_budget,passed,recovery_mode="no-change",allow_focus_retry=False):
    assert recovery_mode in {"no-change","native","simplify"}
    allowed_recovery=native_recovery_codes if recovery_mode!="no-change" else {"no_change"}
    assert type(retry_budget) is int and retry_budget in (0,1)
    assert len(rows)==len(exchanges)>0
    stages={"stage-"+str(i) for i in range(1,6)}
    seen=set()
    contexts=set()
    retries=0
    recovered=0
    simplified=0
    simplified_recovered=0
    focus_retries=0
    focus_recovered=0
    accepted_main=[]
    for i,(row,ex) in enumerate(zip(rows,exchanges)):
        step=row["step"]
        retry=row.get("retryIndex",0)
        context=row.get("contextId")
        assert type(retry) is int and retry in (0,1) and retry<=retry_budget
        assert step in steps and step==ex["step"] and retry==ex.get("retryIndex",0)
        assert isinstance(context,str) and bool(re.fullmatch(r"[A-Za-z0-9_-]{1,80}",context))
        assert context==ex.get("contextId") and context not in contexts
        assert (step,retry) not in seen and type(row["accepted"]) is bool
        if retry:
            assert (step in stages or (allow_focus_retry and step=="refine" and recovery_mode!="no-change")) and i>0
            previous=rows[i-1]
            assert previous["step"]==step and previous.get("retryIndex",0)==0
            permitted={"focus_violation"} if step=="refine" else allowed_recovery
            # This advisory retry is already implemented by native HOP, only on late drawing stages.
            if recovery_mode!="no-change" and step in {"stage-3","stage-4","stage-5"}:
                permitted=permitted|{"continuity_occlusion"}
            assert previous["accepted"] is False and previous.get("rejectionCode") in permitted
            assert context==previous["contextId"]+"-retry-1"
            needs_simple=recovery_mode=="simplify" and previous.get("rejectionCode") in primitive_recovery_codes|{"continuity_occlusion"}
            if ex.get("sent") is True:
                assert (ex.get("primitiveOnly") is True)==needs_simple
            if ex.get("primitiveOnly") is True:
                assert needs_simple
                simplified+=1
                simplified_recovered+=int(row["accepted"])
            if step=="refine":
                focus_retries+=1
                focus_recovered+=int(row["accepted"])
            else:
                retries+=1
                recovered+=int(row["accepted"])
        else:
            assert (step,1) not in seen and "primitiveOnly" not in ex
        seen.add((step,retry))
        contexts.add(context)
        if row["accepted"] and step in stages|{"plan","refine"}:
            accepted_main.append(step)
    if passed:
        assert accepted_main==["plan"]+["stage-"+str(i) for i in range(1,6)]+["refine"]
        assert retries==recovered and focus_retries==focus_recovered
        for i,row in enumerate(rows):
            if row["step"] in stages|{"plan","refine"} and not row["accepted"]:
                assert i+1<len(rows) and rows[i+1]["step"]==row["step"] and rows[i+1].get("retryIndex")==1
    result={"retries":retries,"recoveredStages":recovered,"simplifiedRetries":simplified,"simplifiedRecoveredStages":simplified_recovered}
    if allow_focus_retry:
        result.update(focusRetries=focus_retries,focusRecovered=focus_recovered)
    return result

technique_ids={"atmospheric-depth","water-reflection","floor-perspective","local-lights","overlapping-ridges","sky-ramp","street-perspective","facade-depth","sparse-grain","radial-glow"}
def technique_trace(rows,passed):
    selected=[]
    for row in rows:
        if "techniqueId" not in row:
            continue
        assert row["techniqueId"] in technique_ids
        assert row["step"] in {"stage-"+str(i) for i in range(1,6)}
        if row.get("sent") is True:
            selected.append(row["techniqueId"])
    if passed:
        assert selected
    return {"mode":"library","delivered":len(selected),"distinct":len(set(selected)),"ids":selected}

scene_expected={
    "night-wet-alley":(76800,{"mood":"blue","horizonPercent":40,"vanishingPercent":50,"lampsPerSide":2,"shadows":False,"reflections":True,"shadowDirection":"right"}),
    "rose-dry-alley":(589824,{"mood":"rose","horizonPercent":40,"vanishingPercent":50,"lampsPerSide":3,"shadows":True,"reflections":False,"shadowDirection":"left"})
}
scene_checks={"authorParameters","coverage","palette","layers","undo","originUnchanged"}
scene_failures={"missing_reply","scene_packet","scene_context","scene_native","native_preview"}

def summarize_scene(case,exchanges):
    cid=case["caseId"]
    total,expected_params=scene_expected[cid]
    assert len(exchanges)==1 and exchanges[0]["step"]=="scene-design"
    assert exchanges[0]["retryIndex"]==0 and exchanges[0]["canvasBound"] is None and exchanges[0]["primitiveOnly"] is None
    checks=checks_for(case,scene_checks)
    metrics=case["metrics"]
    assert set(metrics)=={"painted","total","colors","layers","strongEdges"} and all(count(v) is not None for v in metrics.values())
    assert metrics["total"]==total and 0<=metrics["painted"]<=total
    assert type(case["nativeAccepted"]) is bool and type(case["passed"]) is bool
    assert count(case["operations"]) is not None and count(case["objects"]) is not None
    params=case.get("parameters")
    if case["nativeAccepted"]:
        assert case.get("failure") is None
        assert isinstance(params,dict) and set(params)==set(expected_params)
        assert params["mood"] in {"blue","rose","amber"} and params["shadowDirection"] in {"left","right"}
        for key,lo,hi in (("horizonPercent",30,55),("vanishingPercent",35,65),("lampsPerSide",2,3)):
            assert type(params[key]) is int and lo<=params[key]<=hi
        assert type(params["shadows"]) is bool and type(params["reflections"]) is bool
        assert checks["authorParameters"]==(params==expected_params)
        assert checks["coverage"]==(metrics["painted"]==total) and checks["palette"]==(metrics["colors"]>=6)
        assert checks["layers"]==(metrics["layers"]==2+int(params["shadows"])+int(params["reflections"]))
        assert case["objects"]==2*params["lampsPerSide"] and 0<case["operations"]<=384
        assert case["passed"]==all(checks.values())
    else:
        assert params is None and case.get("failure") in scene_failures and not case["passed"]
        assert case["operations"]==0 and case["objects"]==0 and metrics["painted"]==0
        assert not any(checks[k] for k in scene_checks-{"originUnchanged"})
    emit("D09_REAL_SCENE_CHOICE",{"case":cid,"nativeAccepted":case["nativeAccepted"],"passed":case["passed"],"checks":checks,"metrics":metrics,
         "operations":case["operations"],"objects":case["objects"],"parameters":params,"failure":case.get("failure"),"exchange":exchanges[0],
         "renderedBy":"EXISTING_NATIVE_SCENE_TOOL","artisticQuality":"NOT_REVIEWED"})

spatial_expected={
    "spatial-single-table":(1,{"mood":"amber","horizonPercent":45,"vanishingPercent":55,"items":[{"objectId":"table","side":"left","depth":"near","size":"medium","mirror":True}]}),
    "spatial-city-accent":(3,{"mood":"blue","horizonPercent":40,"vanishingPercent":50,"items":[{"objectId":"tram","side":"left","depth":"near","size":"medium","mirror":False},{"objectId":"pine","side":"right","depth":"far","size":"small","mirror":False},{"objectId":"lantern","side":"center","depth":"middle","size":"small","mirror":False}]})
}
spatial_checks={"authorParameters","paletteApplied","bounds","depthOrder","basePreserved","visibleChange","undo","originUnchanged"}
spatial_failures={"missing_reply","spatial_context","spatial_packet","spatial_native","native_preview"}

def summarize_spatial(case,exchanges):
    cid=case["caseId"]
    base,expected_params=spatial_expected[cid]
    palette_mode="atmosphere" if cid=="spatial-city-accent" else "catalogue"
    assert case["paletteMode"]==palette_mode and count(case["paletteAdaptedObjects"]) is not None
    assert len(exchanges)==1 and exchanges[0]["step"]=="spatial-design"
    assert exchanges[0]["retryIndex"]==0 and exchanges[0]["canvasBound"] is None and exchanges[0]["primitiveOnly"] is None
    checks=checks_for(case,spatial_checks)
    metrics=case["metrics"]
    assert set(metrics)=={"painted","total","colors","layers","strongEdges"} and all(count(v) is not None for v in metrics.values())
    assert metrics["total"]==76800 and 0<=metrics["painted"]<=76800
    assert type(case["nativeAccepted"]) is bool and type(case["passed"]) is bool
    assert all(count(case[k]) is not None for k in ("operations","objects","baseLayers","createdLayers","visibleChanged"))
    assert case["baseLayers"]==base and metrics["layers"]==base+case["createdLayers"] and case["visibleChanged"]<=76800
    params=case.get("parameters")
    if case["nativeAccepted"]:
        assert case.get("failure") is None
        assert isinstance(params,dict) and set(params)==set(expected_params)
        assert params["mood"] in {"blue","rose","amber"}
        for key,lo,hi in (("horizonPercent",30,55),("vanishingPercent",35,65)):
            assert type(params[key]) is int and lo<=params[key]<=hi
        assert isinstance(params["items"],list) and 1<=len(params["items"])<=4
        for item in params["items"]:
            assert isinstance(item,dict) and set(item)=={"objectId","side","depth","size","mirror"}
            assert item["objectId"] in {"facade","tram","pine","table","lantern"}
            assert item["side"] in {"left","center","right"} and item["depth"] in {"far","middle","near"} and item["size"] in {"small","medium","large"}
            assert type(item["mirror"]) is bool
        assert checks["authorParameters"]==(params==expected_params)
        assert checks["visibleChange"]==(case["visibleChanged"]>0)
        assert case["objects"]==len(params["items"]) and 0<case["operations"]<=384 and 1<=case["createdLayers"]<=case["objects"]
        assert 0<=case["paletteAdaptedObjects"]<=case["objects"]
        if checks["paletteApplied"]:
            assert case["paletteAdaptedObjects"]==(case["objects"] if palette_mode=="atmosphere" else 0)
        assert case["passed"]==all(checks.values())
    else:
        assert params is None and case.get("failure") in spatial_failures and not case["passed"]
        assert all(case[k]==0 for k in ("operations","objects","createdLayers","visibleChanged","paletteAdaptedObjects"))
        assert metrics["painted"]==(76800 if base==3 else 0)
        assert not any(checks[k] for k in spatial_checks-{"originUnchanged"})
    emit("D09_REAL_SPATIAL_CHOICE",{"case":cid,"nativeAccepted":case["nativeAccepted"],"passed":case["passed"],"checks":checks,"metrics":metrics,
         **{k:case[k] for k in ("operations","objects","baseLayers","createdLayers","visibleChanged","paletteMode","paletteAdaptedObjects")},"parameters":params,"failure":case.get("failure"),"exchange":exchanges[0],
         "renderedBy":"EXISTING_NATIVE_SPATIAL_TOOLS","artisticQuality":"NOT_REVIEWED"})

lighting_ids={s+"-"+r for s in ("none","short-left","short-right","long-left","long-right") for r in ("dry","damp","wet")}
lighting_expected={"lighting-wet-tram":("short-right-wet",1),"lighting-dry-group":("short-left-dry",2)}
lighting_checks={"authorChoice","objectsPreserved","layersOrdered","effectsVisible","basePreserved","undo","originUnchanged"}
lighting_failures={"missing_reply","lighting_packet","lighting_context","lighting_native","native_preview"}
lighting_counts=("operations","objects","objectLayers","shadowLayers","reflectionLayers","shadowCommands","reflectionCommands","effectPixels")

def summarize_lighting(case,exchanges):
    cid=case["caseId"]
    expected_choice,objects=lighting_expected[cid]
    available=case["available"]
    assert isinstance(available,list) and 1<=len(available)<=15 and all(isinstance(v,str) and v in lighting_ids for v in available)
    assert len(set(available))==len(available) and expected_choice in available and "none-dry" in available
    assert len(exchanges)==1 and exchanges[0]["step"]=="lighting-design" and exchanges[0]["retryIndex"]==0
    assert exchanges[0]["canvasBound"] is None and exchanges[0]["primitiveOnly"] is None
    checks=checks_for(case,lighting_checks)
    metrics=case["metrics"]
    assert set(metrics)=={"painted","total","colors","layers","strongEdges"} and all(count(v) is not None for v in metrics.values())
    assert metrics["total"]==76800 and metrics["painted"]==76800
    assert type(case["nativeAccepted"]) is bool and type(case["passed"]) is bool
    assert all(count(case[k]) is not None for k in lighting_counts) and case["effectPixels"]<=76800
    choice=case.get("choice")
    if case["nativeAccepted"]:
        assert isinstance(choice,str) and choice in available and case.get("failure") is None
        assert case["objects"]==objects and 1<=case["objectLayers"]<=objects
        assert case["shadowCommands"]==(0 if choice.startswith("none-") else objects)
        assert (case["reflectionCommands"]==0)==choice.endswith("-dry")
        assert case["shadowLayers"]==(case["shadowCommands"]+95)//96
        assert case["reflectionLayers"]==(case["reflectionCommands"]+95)//96
        assert case["shadowCommands"]+case["reflectionCommands"]<case["operations"]<=384
        assert metrics["layers"]==1+case["objectLayers"]+case["shadowLayers"]+case["reflectionLayers"]
        assert checks["authorChoice"]==(choice==expected_choice)
        effect_layers=case["shadowLayers"]+case["reflectionLayers"]
        assert checks["effectsVisible"]==(case["effectPixels"]>0 if effect_layers else case["effectPixels"]==0)
        assert case["passed"]==all(checks.values())
    else:
        assert choice is None and case.get("failure") in lighting_failures and not case["passed"]
        assert all(case[k]==0 for k in lighting_counts) and metrics["layers"]==1
        assert not any(checks[k] for k in lighting_checks-{"originUnchanged"})
    emit("D09_REAL_LIGHTING_CHOICE",{"case":cid,"nativeAccepted":case["nativeAccepted"],"passed":case["passed"],"checks":checks,"metrics":metrics,
        "available":available,"choice":choice,**{k:case[k] for k in lighting_counts},"failure":case.get("failure"),"exchange":exchanges[0],
        "renderedBy":"EXISTING_NATIVE_GROUND_EFFECTS","artisticQuality":"NOT_REVIEWED"})

def summary(path,mode):
    data=read(path)
    assert data["model"]==os.environ["MODEL_ALIAS"] and data["assistantVersion"]=="1.1.78"
    assert data["mode"]==mode and data["responseFormat"]=="json_schema" and data["browserExecuted"] is False and data["seed"]==42
    assert data.get("drawingBounds")=="canvas"
    assert data["temperature"]==0.2 and data["maxTokens"]==4096 and probe_ok(data.get("schemaProbe"))
    cases=data["cases"]
    expected_ids=lighting_expected if mode=="lighting-design" else spatial_expected if mode=="spatial-design" else scene_expected if mode=="scene-design" else command_expected if mode=="command-diagnostic" else expected if mode=="diagnostic" else {"station-night":True}
    assert len(cases)==len(expected_ids) and sorted(row["caseId"] for row in cases)==sorted(expected_ids)
    if mode!="compare":
        assert data["autonomousArtwork"] is False
        if mode=="lighting-design":
            assert data.get("scope")=="NATIVE_LIGHTING_WITH_MODEL_SELECTED_PRESET"
    else:
        assert type(data.get("stageRetries")) is int and data["stageRetries"]==1
        assert data.get("techniqueGuidance")=="library"
        assert data.get("stageRecovery")=="simplify"
    replies=0
    conformant=0
    all_verified=True
    all_passed=True
    for case in cases:
        cid=case["caseId"]
        exchanges=[exchange(r) for r in case["exchanges"]]
        replies+=sum(row["replyVerified"] for row in exchanges)
        conformant+=sum(row["schemaConformant"] is True for row in exchanges)
        all_verified=all_verified and bool(exchanges) and all(row["replyVerified"] and row["sent"] is True and row["schemaBound"] and row["schemaConformant"] is True for row in exchanges)
        assert type(case["passed"]) is bool
        all_passed=all_passed and case["passed"]
        if mode=="lighting-design":
            summarize_lighting(case,exchanges)
        elif mode=="spatial-design":
            summarize_spatial(case,exchanges)
        elif mode=="scene-design":
            summarize_scene(case,exchanges)
        elif mode=="command-diagnostic":
            assert len(exchanges)==1 and exchanges[0]["step"]=="stage-1"
            checks=checks_for(case,command_checks)
            metrics={k:count(case.get(k)) for k in ("expectedChanged","visibleChanged","wrongVisiblePixels","wrongTargetLayerPixels")}
            assert type(case["nativeAccepted"]) is bool and metrics["expectedChanged"]==command_expected[cid] and all(v is not None for v in metrics.values())
            exact=all(checks.values()) and case["nativeAccepted"] and metrics["visibleChanged"]==command_expected[cid] and metrics["wrongVisiblePixels"]==0 and metrics["wrongTargetLayerPixels"]==0
            assert exact==case["passed"]
            layer_audit=validate_layer_audit(case,checks,metrics)
            emit("D09_REAL_COMMAND_CASE",{"responseFormat":"json_schema","case":cid,"nativeAccepted":case["nativeAccepted"],"passed":case["passed"],"checks":checks,"metrics":metrics,"layerAudit":layer_audit,"rejectionCode":enum(case.get("rejectionCode"),codes) if not case["nativeAccepted"] else None,"exchange":exchanges[0]})
        elif mode=="diagnostic":
            assert case["expected"]==expected[cid] and len(exchanges)==1 and exchanges[0]["step"]=="critique"
            inside,outside=counts[cid]
            assert case["changed"]=={"inside":inside,"outside":outside,"total":inside+outside}
            checks=checks_for(case,critique_checks)
            actual=case.get("actual")
            if actual is not None:
                assert set(actual)=={"goal","stage","note"} and all(v in {"met","needs_work","uncertain"} for v in actual.values())
            assert type(case["schemaValid"]) is bool and case["passed"]==(case["schemaValid"] and all(checks.values()))
            emit("D09_REAL_FORMAT_DIAGNOSTIC",{"responseFormat":"json_schema","case":cid,"schemaValid":case["schemaValid"],"passed":case["passed"],"rejectionCode":enum(case.get("rejectionCode"),codes) if not case["schemaValid"] else None,"expected":expected[cid],"actual":actual,"checks":checks,"exchanges":exchanges})
        else:
            compare=case.get("comparison") or {};guided=compare.get("guided") or {}
            rows=case["attempts"]+guided.get("attempts",[])
            metrics=case["metrics"];checks=checks_for(case,painting_checks)
            assert case["passed"]==all(checks.values())
            recovery=validate_attempt_trace(rows,case["exchanges"],data["stageRetries"],case["passed"],data["stageRecovery"])
            technique=technique_trace(case["exchanges"],case["passed"])
            emit("D09_REAL_FORMAT_PAINTING",{"responseFormat":"json_schema","case":cid,"actualModelReplies":sum(row["replyVerified"] for row in exchanges),"passed":case["passed"],
                 "metrics":{k:count(metrics.get(k)) for k in ("painted","total","colors","layers","strongEdges")},"checks":checks,
                 "commonRasterAvailable":digest(compare.get("commonRasterSha256")),"directAccepted":flag(compare.get("directAccepted")),"guidedStatus":enum(guided.get("status"),{"invalid","keep","uncertain","refined"}),
                 "attempts":[attempt(row) for row in rows],"exchanges":exchanges,"stageRecovery":recovery,"techniqueGuidance":technique,"artisticQuality":"NOT_REVIEWED"})
            all_passed=all_passed and guided.get("status") in {"keep","uncertain","refined"}
    emit("D09_REAL_SCHEMA_GATE",{"mode":mode,"cases":len(cases),"replies":replies,"schemaConformant":conformant,"allVerified":all_verified,"allPassed":all_passed})
    assert replies>0 and all_verified and all_passed

if __name__=="__main__":
    assert len(sys.argv)==3
    if sys.argv[1]=="probe":
        probe_report(sys.argv[2])
    else:
        assert sys.argv[2] in {"command-diagnostic","diagnostic","compare","scene-design","spatial-design","lighting-design"}
        summary(sys.argv[1],sys.argv[2])

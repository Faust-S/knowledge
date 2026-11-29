import {createT4OriginalNativeHostNetworkOwner} from './original-native-host-network-owner.mjs';
import {openT4NativeTopologyTransport} from './network-topology.mjs';
import {createT4OriginalVaultNodeSignaturePort} from './original-vault-node-signature.mjs';
import {createT4OriginalVaultSealedContentPort} from './original-vault-sealed-content.mjs';
import {createT4OriginalSignedReplacementHistoryAccess} from './original-signed-replacement-history-access.mjs';
import {createT4OriginalReplacementHistoryClient,createT4OriginalReplacementHistoryServer} from './original-replacement-owner-history-carrier.mjs';
import {isT4OriginalPeerHistoryTlsConnection,createT4OriginalPeerHistoryTlsBinding} from './original-peer-history-tls-connection.mjs';
import {isOriginalKernelNativeRelayForNetworkOwner} from '../../../t3-core/src/t3/original-kernel-native-relay.mjs';

const fail=code=>{throw Object.assign(Error(code),{code,outcome:'DENIED'});};
const requireFunctions=(value,keys)=>{
  if(!value||!keys.every(k=>typeof value[k]==='function'))fail('NATIVE_NETWORK_PROFILE_ORIGINAL_PORTS_REQUIRED');
};

// Complete native T4 profile for one original owner/Workspace/peer route.
// The installed owner explicitly selects this profile, supplies its existing
// authenticated channel, Access, Registry and Vault, and attaches networkOwner
// to its ONE original relay. No default grant, substitute signer, retry timer,
// second relay or new durable state is installed by this composition.
export function createT4OriginalNativeHostNetworkProfile({
  role,technicalWorkspaceId,sourceWorkspaceId,originalWriteOwnerRef,sourceNodeRef,recipientNodeRef,
  scopeRef,ownerEpoch,requiredCryptoSuite,getMode:originalGetMode,
  originalAccess,originalVault,originalTopology,originalPeerHistory,originalPorts,
  readOriginalBaselineAdmissionInput=null,originalFreshWorkspaceBaseline=null,readOriginalNetworkResumeInput,onStep,monotonicNow,enableSourceEventWindowRead=false,enableSourceCaptureBinding=false,enableRecipientResultRead=false,
  enableOriginalCommitOrder=false,enableOriginalTechnicalObjectHistory=false,enableOriginalObjectCatalogWindow=false,enableOriginalRecipientFrontierCommitOrder=false,enableOriginalDispatchEvidence=false,
  enableOriginalMultipartNegotiation=false,enableOriginalReplacementMultipartNegotiation=false,
  enableOriginalReplacementAttempts=true,
}={}){
  if(typeof enableOriginalReplacementAttempts!=='boolean')fail('NATIVE_NETWORK_PROFILE_REPLACEMENT_ATTEMPTS_INVALID');
  if(typeof enableOriginalReplacementMultipartNegotiation!=='boolean'||
    (enableOriginalReplacementMultipartNegotiation&&(!enableOriginalMultipartNegotiation||!enableOriginalReplacementAttempts)))
    fail('NATIVE_NETWORK_PROFILE_REPLACEMENT_MULTIPART_REQUIRED');
  if(typeof enableOriginalMultipartNegotiation!=='boolean'||(enableOriginalMultipartNegotiation&&
    (!['SOURCE','RECIPIENT'].includes(role)||!enableOriginalTechnicalObjectHistory||!enableSourceEventWindowRead||
      !enableSourceCaptureBinding||!enableRecipientResultRead||
      (role==='SOURCE'?(!enableOriginalCommitOrder||!enableOriginalDispatchEvidence||
        !['authorizeOriginalMultipartAssetCapture','authorizeOriginalMultipartBacking'].every(k=>typeof originalPorts?.[k]==='function')):
        !enableOriginalRecipientFrontierCommitOrder))))
    fail('NATIVE_NETWORK_PROFILE_MULTIPART_REQUIRED');
  if(typeof enableOriginalRecipientFrontierCommitOrder!=='boolean'||(enableOriginalRecipientFrontierCommitOrder&&
    (role!=='RECIPIENT'||!enableOriginalTechnicalObjectHistory||typeof originalPorts?.withOriginalHistoryReadBoundary!=='function')))
    fail('NATIVE_NETWORK_PROFILE_RECIPIENT_COMMIT_ORDER_REQUIRED');
  if(typeof enableOriginalDispatchEvidence!=='boolean'||(enableOriginalDispatchEvidence&&
    (role!=='SOURCE'||!enableOriginalCommitOrder||!enableOriginalTechnicalObjectHistory)))
    fail('NATIVE_NETWORK_PROFILE_DISPATCH_EVIDENCE_REQUIRED');
  if(typeof enableOriginalObjectCatalogWindow!=='boolean'||(enableOriginalObjectCatalogWindow&&!enableOriginalTechnicalObjectHistory))
    fail('NATIVE_NETWORK_PROFILE_OBJECT_CATALOG_REQUIRED');
  if(typeof enableOriginalTechnicalObjectHistory!=='boolean'||
    (enableOriginalTechnicalObjectHistory&&role==='SOURCE'&&!enableOriginalCommitOrder))
    fail('NATIVE_NETWORK_PROFILE_TECHNICAL_OBJECT_HISTORY_REQUIRED');
  if(typeof enableOriginalCommitOrder!=='boolean'||(enableOriginalCommitOrder&&
    (role!=='SOURCE'||!enableSourceEventWindowRead||
      typeof originalPorts?.withOriginalHistoryReadBoundary!=='function')))
    fail('NATIVE_NETWORK_PROFILE_COMMIT_ORDER_REQUIRED');
  if(typeof enableRecipientResultRead!=='boolean'||typeof enableSourceCaptureBinding!=='boolean'||(enableSourceCaptureBinding&&!enableSourceEventWindowRead)||typeof enableSourceEventWindowRead!=='boolean'||!['SOURCE','RECIPIENT'].includes(role)||typeof originalGetMode!=='function'||
    !originalAccess||!originalVault||!originalPorts||
    (originalFreshWorkspaceBaseline===null?typeof readOriginalBaselineAdmissionInput!=='function':readOriginalBaselineAdmissionInput!==null)||
    typeof readOriginalNetworkResumeInput!=='function')fail('NATIVE_NETWORK_PROFILE_ORIGINAL_PORTS_REQUIRED');
  requireFunctions(originalVault,['readEncryptedVault','unlockPassphrase']);
  requireFunctions(originalTopology,['readOriginalTopology','verifyOriginalEndpoint','authorizeOriginalOperation','getAuthorizationHeader']);
  requireFunctions(originalPeerHistory,['readOriginalPeerContext','invokeOriginalPeerHistory']);
  if(originalGetMode()!=='T4_NETWORK')fail('NATIVE_NETWORK_PROFILE_MODE_DISABLED');
  const source=role==='SOURCE',localNodeRef=source?sourceNodeRef:recipientNodeRef,
    peerNodeRef=source?recipientNodeRef:sourceNodeRef;
  let closed=false,transport=null;
  const getMode=()=>closed?'LOCAL_T3':originalGetMode();
  const {registry,access,originalEvaluator,expectedContext,clock=Date.now}=originalAccess;
  const subject=Object.freeze({...expectedContext});
  const signed={access,expectedContext:subject,clock};
  const common={workspaceId:sourceWorkspaceId,originalWriteOwnerRef,scopeRef,ownerEpoch,getMode};
  const keys={...common,...signed,registry,originalEvaluator,requiredCryptoSuite};
  const {localKeyRef,remoteKeyRef,recipientKeyRef,readEncryptedVault,unlockPassphrase}=originalVault;
  const {topology,objectFamily,serverNodeRef,readOriginalTopology,verifyOriginalEndpoint,authorizeOriginalOperation,
    getAuthorizationHeader,verifyOriginalOwnerAgreement,fetchImpl,maxBytes,timeoutMs}=originalTopology;
  const route={...common,localNodeRef,peerNodeRef};
  const tlsPeer=isT4OriginalPeerHistoryTlsConnection(originalPeerHistory);
  if(tlsPeer&&['workspaceId','originalWriteOwnerRef','scopeRef','ownerEpoch','localNodeRef','peerNodeRef'].some(k=>originalPeerHistory.identity[k]!==route[k]))
    fail('NATIVE_NETWORK_PROFILE_ORIGINAL_PEER_MISMATCH');
  let tlsBinding=null,boundRelay=null;
  try{
    if(tlsPeer)tlsBinding=createT4OriginalPeerHistoryTlsBinding({connection:originalPeerHistory,getMode});
    const {readOriginalPeerContext,invokeOriginalPeerHistory}=tlsBinding??originalPeerHistory;
    // Native TLS already authenticates the actual incoming bounded read.
    // Reuse that proof rather than requiring each installed product to
    // reconstruct it. Custom carriers must still supply their own guard;
    // an explicit owner callback is preserved, including its denials.
    const effectivePorts=tlsBinding!==null&&originalPorts.authorizeOriginalReplacementHistoryCaller===undefined?
      Object.freeze({...originalPorts,authorizeOriginalReplacementHistoryCaller:tlsBinding.authorizeOriginalHistoryCaller}):originalPorts;
    const carrier={...route,readOriginalPeerContext};
    const signature=createT4OriginalVaultNodeSignaturePort({...keys,localNodeRef,remoteNodeRef:peerNodeRef,
      localKeyRef,remoteKeyRef,readEncryptedVault,unlockPassphrase,requireDurableNetworkKeyBinding:true});
    const sealed=createT4OriginalVaultSealedContentPort({...keys,role,sourceNodeRef,recipientNodeRef,recipientKeyRef,
      ...(!source?{readEncryptedVault,unlockPassphrase}:{}),enableOriginalReplacementBinding:true,
      enableOriginalMultipartBinding:enableOriginalMultipartNegotiation});
    const history=createT4OriginalSignedReplacementHistoryAccess({...common,...signed,technicalWorkspaceId,
      sourceNodeRef,recipientNodeRef,localNodeRef,enableOriginalEligibilityRead:enableOriginalReplacementAttempts,enableOriginalSourceWindowRead:enableSourceEventWindowRead,enableOriginalRecipientResultRead:enableRecipientResultRead});
    const client=createT4OriginalReplacementHistoryClient({...carrier,invokeOriginalPeerHistory});
    transport=openT4NativeTopologyTransport({topology,workspaceId:sourceWorkspaceId,objectFamily,serverNodeRef,
      nativeWireProfile:'INDEXED',getMode,readOriginalTopology,verifyOriginalEndpoint,authorizeOriginalOperation,
      getAuthorizationHeader,verifyOriginalOwnerAgreement,fetchImpl,maxBytes,timeoutMs,originalSignedAccess:signed});
    const networkOwner=createT4OriginalNativeHostNetworkOwner({role,technicalWorkspaceId,sourceWorkspaceId,
      originalWriteOwnerRef,sourceNodeRef,recipientNodeRef,scopeRef,ownerEpoch,requiredCryptoSuite,getMode,originalPorts:effectivePorts,
      nativeTopologyTransport:transport,originalVaultNodeSignaturePort:signature,originalVaultSealedContentPort:sealed,
      originalSignedReplacementHistoryAccess:history,originalReplacementHistoryClient:client,
      readOriginalBaselineAdmissionInput,originalFreshWorkspaceBaseline,readOriginalNetworkResumeInput,onStep,monotonicNow,
      requireSignedTopologyAccess:true,requireOriginalVaultNodeSignature:true,requireDurableNetworkKeyBinding:true,
      requireOriginalVaultSealedContent:true,enablePublicationIndexMigration:true,enableExplicitNetworkResume:true,
      enableLocalSourceCapture:source,enableLocalRecipientResultVerification:!source,enableRecipientResultRead,enableHistoricalAcknowledgementRecovery:source,enableLocalRetiredRecipientRecovery:!source,
      enableLocalReplacementRecovery:true,enableReplacementTerminalRecovery:true,enableReplacementEligibilityRead:enableOriginalReplacementAttempts,enableSourceEventWindowRead,enableSourceCaptureBinding,enableOriginalCommitOrder,enableOriginalTechnicalObjectHistory,enableOriginalObjectCatalogWindow,enableOriginalRecipientFrontierCommitOrder,enableOriginalDispatchEvidence,enableOriginalMultipartNegotiation,enableOriginalReplacementMultipartNegotiation,
      // Existing terminal evidence remains readable. Only the creation and
      // advancement of replacement attempts is optional in this composition.
      enableReplacementSourceAdmission:source&&enableOriginalReplacementAttempts,
      enableReplacementSourceContent:source&&enableOriginalReplacementAttempts,
      enableReplacementSourceAckConfirmation:source&&enableOriginalReplacementAttempts,
      enableReplacementRecipientAdmission:!source&&enableOriginalReplacementAttempts,
      enableReplacementRecipientContent:!source&&enableOriginalReplacementAttempts,
      enableReplacementRecipientApply:!source&&enableOriginalReplacementAttempts});
    const close=()=>{if(closed)return;closed=true;try{transport.close();}finally{tlsBinding?.close();}};
    return Object.freeze({schema:'IWXA_T4_ORIGINAL_NATIVE_HOST_NETWORK_PROFILE_V1',role,networkOwner,
      // This receiver is installed on the original authenticated peer channel,
      // never as a browser relay verb or a new network service. The relay
      // reserves the very same Kernel command slot used by its Host wake.
      bindOriginalPeerHistoryReceiver(relay){
        if(closed||!isOriginalKernelNativeRelayForNetworkOwner(relay,networkOwner)||
          typeof relay.readOriginalReplacementOwnerHistory!=='function')fail('NATIVE_NETWORK_PROFILE_ORIGINAL_RELAY_REQUIRED');
        const readOriginalReplacementOwnerHistory=input=>relay.readOriginalReplacementOwnerHistory(input);
        if(tlsBinding){
          const receiver=tlsBinding.bindReceiver(readOriginalReplacementOwnerHistory);boundRelay=relay;return receiver;
        }
        return createT4OriginalReplacementHistoryServer({...carrier,readOriginalReplacementOwnerHistory});
      },...(tlsPeer?{replaceOriginalPeerHistoryConnection({relay,connection}={}){
        if(closed||relay!==boundRelay||!isOriginalKernelNativeRelayForNetworkOwner(relay,networkOwner))
          fail('NATIVE_NETWORK_PROFILE_ORIGINAL_RELAY_REQUIRED');
        tlsBinding.replaceConnection(connection);
      }}:{}),close});
  }catch(error){closed=true;try{transport?.close();}finally{if(tlsPeer)(tlsBinding??originalPeerHistory).close();}throw error;}
}

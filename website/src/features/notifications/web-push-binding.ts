import type {SubscriptionRole} from './subscription-api';
export function workerBindingReceipt(value:unknown,ownerId:string,role:SubscriptionRole,background:boolean,now=Date.now()){
 const data=value as {id?:unknown;ownerId?:unknown;bindingId?:unknown;platform?:unknown;isActive?:unknown};
 if(!data||data.ownerId!==ownerId||data.platform!=='WEB'||data.isActive!==true||typeof data.id!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(data.id)||data.bindingId!==data.id||!['CUSTOMER','ASTROLOGER'].includes(role)||typeof background!=='boolean')throw Error('Browser push ownership receipt is invalid.');
 return{ownerId,bindingId:data.id,role,background,expiresAt:now+86400000};
}

/** Web receives only an opaque wake ID. Never auto-display caller text or URLs. */
export function webPushContent(platform:string|undefined,title:string,body:string,data:Record<string,string>|undefined,ownerId:string,bindingId?:string):{notification?:{title:string;body:string};data:Record<string,string>}{
 if(platform!=='WEB')return{notification:{title,body},data:{...(data??{}),ownerId}};
 if(process.env.WEB_PUSH_DEVICES_ENABLED!=='true')throw Error('WEB_PUSH_DISABLED');
 const notificationId=data?.notificationId;if(!notificationId||!/^[A-Za-z0-9_-]{1,120}$/.test(notificationId))throw Error('WEB_PUSH_NOTIFICATION_REFERENCE_REQUIRED');
 if(!bindingId||!/^[A-Za-z0-9_-]{1,128}$/.test(bindingId))throw Error('WEB_PUSH_BINDING_REQUIRED');
 return{data:{notificationId,ownerId,bindingId}};
}

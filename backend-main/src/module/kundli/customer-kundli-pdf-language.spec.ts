jest.mock('../../common/guards/supabase-auth.guard', () => ({ SupabaseAuthGuard: class {} }));
jest.mock('./guards/kundli-subscription.guard', () => ({ KundliSubscriptionGuard: class {} }));
import { BadRequestException, StreamableFile, UnauthorizedException } from '@nestjs/common';
import type { Response } from 'express';
import { KundliController } from './kundli.controller';

describe('Customer Kundli PDF language parity', () => {
  function setup() {
    const generateMyKundli = jest.fn().mockResolvedValue({userId:'synthetic',profile:{profileId:'p',name:'Synthetic',gender:'OTHER',dob:'1995-08-15',tob:'10:30',lat:0,lon:0,timezone:0},kundli:{id:'k'},report:{}});
    const generateProfileKundliPdf = jest.fn().mockResolvedValue(Buffer.from('%PDF-1.4'));
    const controller = new KundliController({generateMyKundli} as never,{} as never,{generateProfileKundliPdf} as never,{} as never,{} as never);
    const response = {set:jest.fn()} as unknown as Response;
    return {controller,response,generateMyKundli,generateProfileKundliPdf};
  }
  it.each(['en','hi'])('passes %s through calculation and PDF rendering',async language=>{
    const r=setup();expect(await r.controller.downloadMyKundliPdf({sub:'synthetic'} as never,r.response,language)).toBeInstanceOf(StreamableFile);
    expect(r.generateMyKundli).toHaveBeenCalledWith('synthetic',language);
    expect(r.generateProfileKundliPdf).toHaveBeenCalledWith(expect.objectContaining({lang:language}));
  });
  it('preserves the default English response for existing Flutter clients',async()=>{
    const r=setup();await r.controller.downloadMyKundliPdf({sub:'synthetic'} as never,r.response);expect(r.generateMyKundli).toHaveBeenCalledWith('synthetic','en');
  });
  it('rejects unsupported languages before any calculation',async()=>{
    const r=setup();await expect(r.controller.downloadMyKundliPdf({sub:'synthetic'} as never,r.response,'../../private')).rejects.toBeInstanceOf(BadRequestException);expect(r.generateMyKundli).not.toHaveBeenCalled();
  });
  it('requires an authenticated identity',async()=>{
    const r=setup();await expect(r.controller.downloadMyKundliPdf({} as never,r.response,'hi')).rejects.toBeInstanceOf(UnauthorizedException);expect(r.generateMyKundli).not.toHaveBeenCalled();
  });
});

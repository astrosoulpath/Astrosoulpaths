import { KundliService } from './kundli.service';
import { generateKundliHash } from '../../common/utlis/hash.util';

describe('Kundli one-to-one cache language isolation', () => {
  const birth={dob:'1995-08-15',tob:'10:30',lat:25.5941,lon:85.1376,timezone:5.5};
  function setup() {
    const rows=new Map<string,{id:string;hash:string}>();
    const repo={findByHash:jest.fn(async (hash:string)=>rows.get(hash)??null),createKundli:jest.fn(async (data:{hash:string})=>{const row={id:'cache-'+rows.size,hash:data.hash};rows.set(data.hash,row);return row;}),findKundliData:jest.fn(),saveKundliData:jest.fn()};
    return {repo,rows,service:new KundliService(repo as never,{} as never,{} as never,{} as never)};
  }
  it('uses separate Kundli rows for English and Hindi and reuses each language',async()=>{
    const r=setup();const en=await r.service.getOrCreateKundli({...birth,lang:'en'}),hi=await r.service.getOrCreateKundli({...birth,lang:'hi'});
    expect(en.id).not.toBe(hi.id);expect((await r.service.getOrCreateKundli({...birth,lang:'en'})).id).toBe(en.id);expect(r.repo.createKundli).toHaveBeenCalledTimes(2);
    expect(en.hash).not.toBe(generateKundliHash(birth)); // Legacy rows remain unmodified.
  });
  it('canonicalizes default/whitespace language and leaves birth inputs untouched',async()=>{
    const r=setup(),input={...birth,lang:' HI '};const before={...input};
    expect((await r.service.getOrCreateKundli(input)).id).toBe((await r.service.getOrCreateKundli({...birth,lang:'hi'})).id);
    expect((await r.service.getOrCreateKundli(birth)).id).toBe((await r.service.getOrCreateKundli({...birth,lang:'en'})).id);expect(input).toEqual(before);
  });
  it('uses requested report language for helper lookup and persistence',async()=>{
    const r=setup();await r.service.findKundliData({...birth,lang:'en'},'hi');const id=[...r.rows.values()][0].id;
    await r.service.saveKundliData(birth,{vedic:{synthetic:true}},'hi');expect(r.rows.size).toBe(1);expect(r.repo.findKundliData).toHaveBeenCalledWith(id,'hi');expect(r.repo.saveKundliData).toHaveBeenCalledWith(id,'hi',{vedic:{synthetic:true}});
  });
  it('recovers a confirmed concurrent unique-hash winner',async()=>{
    const r=setup();r.repo.createKundli.mockImplementationOnce(async data=>{r.rows.set(data.hash,{id:'winner',hash:data.hash});throw Object.assign(new Error('synthetic unique race'),{code:'P2002'});});expect((await r.service.getOrCreateKundli(birth)).id).toBe('winner');
  });
  it('does not swallow unrelated or unconfirmed database errors',async()=>{
    for(const code of ['P2002','P2003']){const r=setup(),error=Object.assign(new Error('synthetic error'),{code});r.repo.createKundli.mockRejectedValueOnce(error);await expect(r.service.getOrCreateKundli(birth)).rejects.toBe(error);}
  });
});

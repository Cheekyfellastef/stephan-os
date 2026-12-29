# Run locally from the repository root with Python 3 and PyYAML. No GitHub calls or signing.
import yaml,tempfile,os,time,json,urllib.request,unittest.mock as m
w=yaml.safe_load(open('.github/workflows/reviewer-deployment-approval.yml'))
job=w['jobs']['approve']
assert job['environment']=='reviewer-first-release'
assert list(w[True])==['workflow_dispatch']
assert len(job['steps'])==2
src=job['steps'][0]['run'].split("<<'PY'\n")[1].split('\nPY')[0]
head='c'*40
defaults=dict(GITHUB_SHA=head,GITHUB_WORKFLOW_SHA=head,GITHUB_RUN_ID='100',GITHUB_RUN_ATTEMPT='1',GITHUB_ACTOR_ID='267490109',GITHUB_ACTOR='operator',GITHUB_TRIGGERING_ACTOR='operator',GITHUB_REF='refs/heads/main',GH_TOKEN='fixture',GITHUB_OUTPUT='output',PLAN='a'*64,MODE='PROVISION',EXPIRES=str(int(time.time())+600),REVIEWER_ID='246',ENVIRONMENT_ID='123')
row=dict(comment='APPROVE PROVISION '+head+' '+defaults['PLAN']+' '+defaults['EXPIRES'],state='approved',user=dict(type='User',id=246),environments=[dict(name='reviewer-first-release',id=123)])
def check(valid=False,rows=[row],main=head,**changes):
    with tempfile.TemporaryDirectory() as tmp,m.patch.dict(os.environ,{**defaults,**changes}):
        cwd=os.getcwd()
        os.chdir(tmp)
        def fake(request,timeout):
            f=m.MagicMock()
            f.url=request.full_url
            f.__enter__.return_value=f
            f.read.return_value=json.dumps(rows if f.url.endswith('approvals') else {'object':{'sha':main}})
            return f
        try:
            with m.patch.object(urllib.request,'urlopen',fake):exec(src,{})
        except SystemExit:
            assert not valid and not os.path.exists('decision.json')
        else:
            assert valid
            assert json.load(open('decision.json'))['installationAuthority'] is False
            assert open('output').read()=='digest=sha256:'+'a'*64+'\n'
        finally:os.chdir(cwd)
for mode in ['PROVISION','COUNTERSIGN']:check(True,MODE=mode,rows=[dict(row,comment=row['comment'].replace('PROVISION',mode))])
for rows in [[dict(row,comment="APPROVE")],[],[row,row],[dict(row,state='rejected')],[dict(row,user=dict(type='User',id=267490109))],[dict(row,environments=[])]]:check(rows=rows)
for k,v in dict(main='0'*40,PLAN='a'*64+'\n',MODE='INSTALL',EXPIRES='1000000000',REVIEWER_ID='267490109',ENVIRONMENT_ID='1',GITHUB_RUN_ATTEMPT='2',GITHUB_WORKFLOW_SHA='d'*40,GITHUB_REF='refs/heads/dev',GITHUB_TRIGGERING_ACTOR='other').items():check(**{k:v})
print('18 isolated checks passed')

# Exercise the actual OpenSSL command against an isolated disposable identity.
import subprocess,hashlib,base64
from pathlib import Path
operator=w['jobs']['operator']
assert 'environment' not in operator
assert "inputs.route == 'OPERATOR_RECEIPT'" in operator['if']
assert "inputs.route == 'INDEPENDENT_APPROVAL'" in job['if']
assert operator['steps'][1]['with']['predicate-type']!=job['steps'][1]['with']['predicate-type']
source=operator['steps'][0]['run'].split("<<'PY'\n")[1].split('\nPY')[0]
with tempfile.TemporaryDirectory() as tmp:
    cwd=os.getcwd()
    os.chdir(tmp)
    try:
        subprocess.run(['openssl','genpkey','-algorithm','RSA','-pkeyopt','rsa_keygen_bits:3072','-out','fixture.pem'],
                       stderr=subprocess.DEVNULL,check=True)
        der=subprocess.check_output(['openssl','pkey','-in','fixture.pem','-pubout','-outform','DER'])
        message='|'.join(['Stephanos.OperatorReceiptOnly.v1','1179385578',head,defaults['MODE'],defaults['PLAN'],defaults['EXPIRES']])
        sig=subprocess.check_output(['openssl','dgst','-sha256','-sign','fixture.pem'],input=message.encode())
        fixture=source.replace('b5301b18840790c10acf7feb4fe860e18291af153466c075f5924cef28b56673',hashlib.sha256(der).hexdigest())
        def run(script,valid=False,**changes):
            for name in ['output','receipt.json']:Path(name).unlink(missing_ok=True)
            config=dict(defaults,MODULUS=base64.b64encode(der[-389:-5]).decode(),SIGNATURE=base64.b64encode(sig).decode())
            config.update(changes)
            def fake(req,timeout):
                response=m.MagicMock()
                response.url=req.full_url
                response.__enter__.return_value=response
                response.read.return_value=json.dumps({'object':{'sha':head}})
                return response
            try:
                with m.patch.dict(os.environ,config),m.patch.object(urllib.request,'urlopen',fake):exec(script,{})
            except (SystemExit,subprocess.CalledProcessError):
                assert not valid and not Path('receipt.json').exists() and not Path('output').exists()
            else:
                assert valid
                receipt=json.load(open('receipt.json'))
                assert receipt['decision']=='OPERATOR_REQUEST_ONLY'
                assert receipt['installationAuthority'] is False and receipt['independentApproval'] is False
        run(fixture,True)
        run(source)
        run(fixture,MODE='COUNTERSIGN')
        run(fixture,PLAN='b'*64)
        run(fixture,GITHUB_RUN_ATTEMPT='2')
        run(fixture,GITHUB_ACTOR_ID='123')
        print('6 sole-operator checks passed')
    finally:os.chdir(cwd)

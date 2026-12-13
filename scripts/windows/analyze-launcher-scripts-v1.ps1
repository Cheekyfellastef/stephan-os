# Fixed source-inspection helper. Input is data for the public parser, never code
# evaluation. No external compiler, module producer or execution policy change.
param()
Set-StrictMode -Version Latest
$ErrorActionPreference='Stop';$ProgressPreference='SilentlyContinue'
[Console]::InputEncoding=[Text.UTF8Encoding]::new($false,$true)
[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false,$true)
$env:PSModulePath=[IO.Path]::Combine($PSHOME,'Modules')
function Stop-LauncherParser([string]$code){throw [InvalidOperationException]::new($code)}
function Stop-LauncherInputError([string]$code,[long]$sourceId,[object[]]$parseErrors){
 $ids=[Collections.Generic.HashSet[string]]::new([StringComparer]::Ordinal)
 foreach($item in $parseErrors){
  if($item.ErrorId-cnotmatch'^[A-Za-z][A-Za-z0-9_]{0,127}$'){Stop-LauncherParser 'LAUNCHER_PARSER_HOST_FAILED'}
  [void]$ids.Add($item.ErrorId);if($ids.Count-gt256){Stop-LauncherParser 'LAUNCHER_PARSER_HOST_FAILED'}
 }
 $script:inputFailure=[ordered]@{schemaVersion='stephanos.launcher-parser-failure.v1';sourceId=$sourceId;errorIds=@($ids|Sort-Object)}
 Stop-LauncherParser $code
}
function Assert-LauncherAdmittedSource([string]$source){
 if($source.Length-gt1048576){Stop-LauncherParser 'LAUNCHER_PARSER_SOURCE_BOUND'}
 $unicode=[Text.RegularExpressions.MatchEvaluator]{param($m)
  $code=[Convert]::ToInt32($m.Groups[1].Value,16)
  if($code-gt0x10ffff-or($code-ge0xd800-and$code-le0xdfff)){Stop-LauncherParser 'LAUNCHER_PARSER_UNSUPPORTED_RESOLUTION_INPUT'}
  return [char]::ConvertFromUtf32($code)
 }
 $value=[regex]::Replace($source,'`[uU]\{([0-9a-fA-F]{1,6})\}',$unicode)
 $value=[regex]::Replace($value,'`(?:\r\n|\r|\n)','').Replace('`','')
 $value=[regex]::Replace($value,'[A-Z]',[Text.RegularExpressions.MatchEvaluator]{param($m)$m.Value.ToLowerInvariant()})
 $white=-join(@(0x9,0xa,0xb,0xc,0xd,0x20,0x85,0xa0,0x1680,0x2000,0x2001,0x2002,0x2003,0x2004,0x2005,0x2006,0x2007,0x2008,0x2009,0x200a,0x2028,0x2029,0x202f,0x205f,0x3000,0xfeff)|ForEach-Object{[char]$_})
 $lineEnds="`r`n"+[char]0x85+[char]0x2028+[char]0x2029
 foreach($keyword in @('using',('import-'+'dscresource'))){
  $next=0
  while($next-lt$value.Length){
   $at=$value.IndexOf($keyword,$next,[StringComparison]::Ordinal);if($at-lt0){break};$next=$at+$keyword.Length
   $left=if($at-gt0){[string]$value[$at-1]}else{''};$right=if($next-lt$value.Length){[string]$value[$next]}else{''}
   if($left-cmatch'^[a-z0-9_]$'-or$right-cmatch'^[a-z0-9_]$'){continue}
   if($keyword-cne'using'){Stop-LauncherParser 'LAUNCHER_PARSER_UNSUPPORTED_RESOLUTION_INPUT'}
   $start=$next
   while($start-lt$value.Length){
    if($white.IndexOf($value[$start])-ge0){$start++;continue}
    if($value.Substring($start).StartsWith('<#',[StringComparison]::Ordinal)){$end=$value.IndexOf('#>',$start+2,[StringComparison]::Ordinal);if($end-lt0){Stop-LauncherParser 'LAUNCHER_PARSER_UNSUPPORTED_RESOLUTION_INPUT'};$start=$end+2;continue}
    if($value[$start]-eq'#'){while($start-lt$value.Length-and$lineEnds.IndexOf($value[$start])-lt0){$start++};continue}
    break
   }
   if($start-eq$next){continue}
   foreach($kind in @('module','assembly')){
    if($value.Substring($start).StartsWith($kind,[StringComparison]::Ordinal)){
     $after=$start+$kind.Length;$tail=if($after-lt$value.Length){[string]$value[$after]}else{''}
     if($tail-cnotmatch'^[a-z0-9_]$'){Stop-LauncherParser 'LAUNCHER_PARSER_UNSUPPORTED_RESOLUTION_INPUT'}
    }
   }
  }
 }
}
# Closed JSON data reader. Duplicate/unknown fields and numeric aliases are not
# allowed to collapse into the request identity. It evaluates no input text.
function Read-LauncherJsonSpace{while($script:jpos-lt$script:jtext.Length-and" `t`r`n".IndexOf($script:jtext[$script:jpos])-ge0){$script:jpos++}}
function Read-LauncherJsonString{
 if($script:jpos-ge$script:jtext.Length-or$script:jtext[$script:jpos]-ne'"'){Stop-LauncherParser 'LAUNCHER_PARSER_INPUT_INVALID'};$script:jpos++
 $result=[Text.StringBuilder]::new()
 while($script:jpos-lt$script:jtext.Length){
  $c=$script:jtext[$script:jpos];$script:jpos++
  if($c-eq'"'){return $result.ToString()}
  if([int]$c-lt32){Stop-LauncherParser 'LAUNCHER_PARSER_INPUT_INVALID'}
  if($c-ne'\'){[void]$result.Append($c);continue}
  if($script:jpos-ge$script:jtext.Length){Stop-LauncherParser 'LAUNCHER_PARSER_INPUT_INVALID'}
  $escape=$script:jtext[$script:jpos];$script:jpos++
  switch -CaseSensitive ($escape){
   '"'{[void]$result.Append('"')};'\'{[void]$result.Append('\')};'/'{[void]$result.Append('/')}
   'b'{[void]$result.Append([char]8)};'f'{[void]$result.Append([char]12)};'n'{[void]$result.Append([char]10)};'r'{[void]$result.Append([char]13)};'t'{[void]$result.Append([char]9)}
   'u'{if($script:jpos+4-gt$script:jtext.Length){Stop-LauncherParser 'LAUNCHER_PARSER_INPUT_INVALID'};$hex=$script:jtext.Substring($script:jpos,4);if($hex-cnotmatch'^[a-fA-F0-9]{4}$'){Stop-LauncherParser 'LAUNCHER_PARSER_INPUT_INVALID'};[void]$result.Append([char][Convert]::ToInt32($hex,16));$script:jpos+=4}
   default{Stop-LauncherParser 'LAUNCHER_PARSER_INPUT_INVALID'}
  }
 }
 Stop-LauncherParser 'LAUNCHER_PARSER_INPUT_INVALID'
}
function Read-LauncherJsonValue([int]$depth){
 if($depth-gt4){Stop-LauncherParser 'LAUNCHER_PARSER_INPUT_INVALID'};Read-LauncherJsonSpace
 if($script:jpos-ge$script:jtext.Length){Stop-LauncherParser 'LAUNCHER_PARSER_INPUT_INVALID'}
 $c=$script:jtext[$script:jpos]
 if($c-eq'"'){return Read-LauncherJsonString}
 if($c-eq'{'){
  $script:jpos++;$result=[Collections.Hashtable]::new([StringComparer]::Ordinal);Read-LauncherJsonSpace
  if($script:jpos-ge$script:jtext.Length){Stop-LauncherParser 'LAUNCHER_PARSER_INPUT_INVALID'}
  if($script:jtext[$script:jpos]-eq'}'){$script:jpos++;return $result}
  while($true){
   Read-LauncherJsonSpace;$key=Read-LauncherJsonString
   if($result.ContainsKey($key)){Stop-LauncherParser 'LAUNCHER_PARSER_INPUT_INVALID'}
   Read-LauncherJsonSpace;if($script:jpos-ge$script:jtext.Length-or$script:jtext[$script:jpos]-ne':'){Stop-LauncherParser 'LAUNCHER_PARSER_INPUT_INVALID'};$script:jpos++
   $result[$key]=Read-LauncherJsonValue ($depth+1);Read-LauncherJsonSpace
   if($script:jpos-ge$script:jtext.Length){Stop-LauncherParser 'LAUNCHER_PARSER_INPUT_INVALID'}
   $end=$script:jtext[$script:jpos];$script:jpos++;if($end-eq'}'){return $result};if($end-ne','){Stop-LauncherParser 'LAUNCHER_PARSER_INPUT_INVALID'}
  }
 }
 if($c-eq'['){
  $script:jpos++;$items=[Collections.Generic.List[object]]::new();Read-LauncherJsonSpace
  if($script:jpos-ge$script:jtext.Length){Stop-LauncherParser 'LAUNCHER_PARSER_INPUT_INVALID'}
  if($script:jtext[$script:jpos]-eq']'){$script:jpos++;return ,$items.ToArray()}
  while($true){$items.Add((Read-LauncherJsonValue ($depth+1)));if($items.Count-gt256){Stop-LauncherParser 'LAUNCHER_PARSER_INPUT_BOUND'};Read-LauncherJsonSpace;if($script:jpos-ge$script:jtext.Length){Stop-LauncherParser 'LAUNCHER_PARSER_INPUT_INVALID'};$end=$script:jtext[$script:jpos];$script:jpos++;if($end-eq']'){return ,$items.ToArray()};if($end-ne','){Stop-LauncherParser 'LAUNCHER_PARSER_INPUT_INVALID'}}
 }
 $match=[regex]::Match($script:jtext.Substring($script:jpos),'^(?:0|[1-9][0-9]{0,2})(?=[,}\]\s]|$)')
 if(-not$match.Success){Stop-LauncherParser 'LAUNCHER_PARSER_INPUT_INVALID'};$script:jpos+=$match.Length;return [long]::Parse($match.Value,[Globalization.CultureInfo]::InvariantCulture)
}
function New-LauncherParserTypes{
 $assemblyName=[Reflection.AssemblyName]::new('StephanosLauncherParser_'+[Guid]::NewGuid().ToString('N'))
 $assembly=if($PSVersionTable.PSEdition-eq'Desktop'){[AppDomain]::CurrentDomain.DefineDynamicAssembly($assemblyName,[Reflection.Emit.AssemblyBuilderAccess]::Run)}else{[Reflection.Emit.AssemblyBuilder]::DefineDynamicAssembly($assemblyName,[Reflection.Emit.AssemblyBuilderAccess]::Run)}
 $module=$assembly.DefineDynamicModule('FixedParser');$op=[Reflection.Emit.OpCodes]
 $scheduler=$module.DefineType('NoQueueSchedulerV1',[Reflection.TypeAttributes]'Public,Sealed',[Threading.Tasks.TaskScheduler])
 $initial=$scheduler.DefineField('InitialTask',[Threading.Tasks.Task],[Reflection.FieldAttributes]::Public)
 $thread=$scheduler.DefineField('InitialThread',[int],[Reflection.FieldAttributes]::Public)
 $attempts=$scheduler.DefineField('RetryAttempts',[int],[Reflection.FieldAttributes]::Public)
 $ctor=$scheduler.DefineConstructor([Reflection.MethodAttributes]::Public,[Reflection.CallingConventions]::Standard,[type[]]@())
 $il=$ctor.GetILGenerator();$il.Emit($op::Ldarg_0);$il.Emit($op::Call,[Threading.Tasks.TaskScheduler].GetConstructor([Reflection.BindingFlags]'NonPublic,Instance',$null,[type[]]@(),$null));$il.Emit($op::Ldarg_0);$il.Emit($op::Call,[Threading.Thread].GetProperty('CurrentThread').GetGetMethod());$il.Emit($op::Callvirt,[Threading.Thread].GetProperty('ManagedThreadId').GetGetMethod());$il.Emit($op::Stfld,$thread);$il.Emit($op::Ret)
 $inline=$scheduler.DefineMethod('TryExecuteTaskInline',[Reflection.MethodAttributes]'Family,Virtual,HideBySig',[bool],[type[]]@([Threading.Tasks.Task],[bool]))
 $il=$inline.GetILGenerator();$reject=$il.DefineLabel();$il.Emit($op::Ldarg_2);$il.Emit($op::Brtrue,$reject);$il.Emit($op::Ldarg_0);$il.Emit($op::Ldfld,$initial);$il.Emit($op::Ldarg_1);$il.Emit($op::Ceq);$il.Emit($op::Brfalse,$reject);$il.Emit($op::Ldarg_0);$il.Emit($op::Ldfld,$thread);$il.Emit($op::Call,[Threading.Thread].GetProperty('CurrentThread').GetGetMethod());$il.Emit($op::Callvirt,[Threading.Thread].GetProperty('ManagedThreadId').GetGetMethod());$il.Emit($op::Bne_Un,$reject);$il.Emit($op::Ldarg_0);$il.Emit($op::Ldarg_1);$il.Emit($op::Call,[Threading.Tasks.TaskScheduler].GetMethod('TryExecuteTask',[Reflection.BindingFlags]'NonPublic,Instance'));$il.Emit($op::Ret);$il.MarkLabel($reject);$il.Emit($op::Ldc_I4_0);$il.Emit($op::Ret)
 $scheduler.DefineMethodOverride($inline,[Threading.Tasks.TaskScheduler].GetMethod('TryExecuteTaskInline',[Reflection.BindingFlags]'NonPublic,Instance'))
 $queue=$scheduler.DefineMethod('QueueTask',[Reflection.MethodAttributes]'Family,Virtual,HideBySig',[void],[type[]]@([Threading.Tasks.Task]));$il=$queue.GetILGenerator();$il.Emit($op::Ldarg_0);$il.Emit($op::Ldflda,$attempts);$il.Emit($op::Call,[Threading.Interlocked].GetMethod('Increment',[type[]]@([int].MakeByRefType())));$il.Emit($op::Pop);$il.Emit($op::Ldstr,'LAUNCHER_PARSER_QUEUE_REFUSED');$il.Emit($op::Newobj,[InvalidOperationException].GetConstructor([type[]]@([string])));$il.Emit($op::Throw);$scheduler.DefineMethodOverride($queue,[Threading.Tasks.TaskScheduler].GetMethod('QueueTask',[Reflection.BindingFlags]'NonPublic,Instance'))
 $scheduled=$scheduler.DefineMethod('GetScheduledTasks',[Reflection.MethodAttributes]'Family,Virtual,HideBySig',[Collections.Generic.IEnumerable[Threading.Tasks.Task]],[type[]]@());$il=$scheduled.GetILGenerator();$il.Emit($op::Ldc_I4_0);$il.Emit($op::Newarr,[Threading.Tasks.Task]);$il.Emit($op::Ret);$scheduler.DefineMethodOverride($scheduled,[Threading.Tasks.TaskScheduler].GetMethod('GetScheduledTasks',[Reflection.BindingFlags]'NonPublic,Instance'))
 $schedulerType=$scheduler.CreateType()
 $carrier=$module.DefineType('ParserCarrierV1',[Reflection.TypeAttributes]'Public,Abstract,Sealed')
 $fields=@{}
 foreach($entry in @(@('Source',[string]),@('Ast',[Management.Automation.Language.ScriptBlockAst]),@('Tokens',[Management.Automation.Language.Token[]]),@('Errors',[Management.Automation.Language.ParseError[]]),@('Isolated',[Management.Automation.Runspaces.Runspace]),@('ThrowProbe',[bool]),@('NestedProbe',[bool]),@('NestedBodyRan',[bool]),@('ExpectedThread',[int]),@('ExpectedScheduler',[int]),@('ObservedThread',[int]),@('ObservedScheduler',[int]))){$fields[$entry[0]]=$carrier.DefineField($entry[0],$entry[1],[Reflection.FieldAttributes]'Public,Static')}
 $nested=$carrier.DefineMethod('NestedBody',[Reflection.MethodAttributes]'Public,Static',[void],[type[]]@());$il=$nested.GetILGenerator();$il.Emit($op::Ldc_I4_1);$il.Emit($op::Stsfld,$fields.NestedBodyRan);$il.Emit($op::Ret)
 $run=$carrier.DefineMethod('Run',[Reflection.MethodAttributes]'Public,Static',[void],[type[]]@());$il=$run.GetILGenerator();$previous=$il.DeclareLocal([Management.Automation.Runspaces.Runspace]);$done=$il.DefineLabel();$normal=$il.DefineLabel();$parse=$il.DefineLabel()
 $getRunspace=[Management.Automation.Runspaces.Runspace].GetProperty('DefaultRunspace').GetGetMethod();$setRunspace=[Management.Automation.Runspaces.Runspace].GetProperty('DefaultRunspace').GetSetMethod()
 $il.Emit($op::Call,$getRunspace);$il.Emit($op::Stloc,$previous)
 [void]$il.BeginExceptionBlock()
 $il.Emit($op::Ldsfld,$fields.Isolated);$il.Emit($op::Call,$setRunspace)
 $il.Emit($op::Call,[Threading.Thread].GetProperty('CurrentThread').GetGetMethod());$il.Emit($op::Callvirt,[Threading.Thread].GetProperty('ManagedThreadId').GetGetMethod());$il.Emit($op::Stsfld,$fields.ObservedThread)
 $il.Emit($op::Call,[Threading.Tasks.TaskScheduler].GetProperty('Current').GetGetMethod());$il.Emit($op::Callvirt,[Threading.Tasks.TaskScheduler].GetProperty('Id').GetGetMethod());$il.Emit($op::Stsfld,$fields.ObservedScheduler)
 foreach($pair in @(@('ObservedThread','ExpectedThread'),@('ObservedScheduler','ExpectedScheduler'))){$ok=$il.DefineLabel();$il.Emit($op::Ldsfld,$fields[$pair[0]]);$il.Emit($op::Ldsfld,$fields[$pair[1]]);$il.Emit($op::Beq,$ok);$il.Emit($op::Ldstr,'LAUNCHER_PARSER_CARRIER_CONTEXT_UNPROVEN');$il.Emit($op::Newobj,[InvalidOperationException].GetConstructor([type[]]@([string])));$il.Emit($op::Throw);$il.MarkLabel($ok)}
 $il.Emit($op::Ldsfld,$fields.ThrowProbe);$il.Emit($op::Brfalse,$normal);$il.Emit($op::Ldstr,'LAUNCHER_PARSER_ACTUAL_THROW_CANARY');$il.Emit($op::Newobj,[InvalidOperationException].GetConstructor([type[]]@([string])));$il.Emit($op::Throw);$il.MarkLabel($normal)
 $il.Emit($op::Ldsfld,$fields.NestedProbe);$il.Emit($op::Brfalse,$parse);$il.Emit($op::Ldnull);$il.Emit($op::Ldftn,$nested);$il.Emit($op::Newobj,[Action].GetConstructor([type[]]@([object],[IntPtr])));$il.Emit($op::Newobj,[Threading.Tasks.Task].GetConstructor([type[]]@([Action])));$il.Emit($op::Callvirt,[Threading.Tasks.Task].GetMethod('Start',[type[]]@()));$il.Emit($op::Leave,$done);$il.MarkLabel($parse)
 $parser=[Management.Automation.Language.Parser].GetMethod('ParseInput',[type[]]@([string],[Management.Automation.Language.Token[]].MakeByRefType(),[Management.Automation.Language.ParseError[]].MakeByRefType()))
 if($null-eq$parser){Stop-LauncherParser 'LAUNCHER_PARSER_UNSUPPORTED_CONFIGURATION'}
 $il.Emit($op::Ldsfld,$fields.Source);$il.Emit($op::Ldsflda,$fields.Tokens);$il.Emit($op::Ldsflda,$fields.Errors);$il.Emit($op::Call,$parser);$il.Emit($op::Stsfld,$fields.Ast);$il.Emit($op::Leave,$done)
 $il.BeginFinallyBlock();$il.Emit($op::Ldloc,$previous);$il.Emit($op::Call,$setRunspace);$il.EndExceptionBlock();$il.MarkLabel($done);$il.Emit($op::Ret)
 return @{Scheduler=$schedulerType;Carrier=$carrier.CreateType()}
}
function Invoke-LauncherCarrier([string]$source,[bool]$throwProbe=$false,[bool]$nestedProbe=$false){
 $type=$script:types.Carrier;$type::Source=$source;$type::Ast=$null;$type::Tokens=$null;$type::Errors=$null;$type::ThrowProbe=$throwProbe;$type::NestedProbe=$nestedProbe;$type::NestedBodyRan=$false;$type::Isolated=$script:isolated
 $scheduler=[Activator]::CreateInstance($script:types.Scheduler);$type::ExpectedThread=[Threading.Thread]::CurrentThread.ManagedThreadId;$type::ExpectedScheduler=$scheduler.Id
 $action=[Delegate]::CreateDelegate([Action],$type.GetMethod('Run'));$task=[Threading.Tasks.Task]::new($action);$scheduler.InitialTask=$task
 $before=[Management.Automation.Runspaces.Runspace]::DefaultRunspace;$failure=$null
 try{$task.RunSynchronously($scheduler);$task.GetAwaiter().GetResult()}catch{$failure=$_.Exception;while($null-ne$failure.InnerException){$failure=$failure.InnerException}}
 $restored=[object]::ReferenceEquals($before,[Management.Automation.Runspaces.Runspace]::DefaultRunspace)
 if(-not$restored){Stop-LauncherParser 'LAUNCHER_PARSER_RUNSPACE_RESTORATION_UNPROVEN'}
 return [pscustomobject]@{Ast=$type::Ast;Errors=@($type::Errors);RetryAttempts=$scheduler.RetryAttempts;Failure=$failure;Restored=$restored;SameThread=($type::ObservedThread-eq$type::ExpectedThread);SameScheduler=($type::ObservedScheduler-eq$scheduler.Id);NestedBodyRan=$type::NestedBodyRan}
}
$isolated=$null;$identityPins=[Collections.Generic.List[IDisposable]]::new();$script:inputFailure=$null
try{
 $version=$PSVersionTable.PSVersion.ToString();$edition=[string]$PSVersionTable.PSEdition
 if(-not(($edition-ceq'Desktop'-and$version.StartsWith('5.1.'))-or($edition-ceq'Core'-and$version.StartsWith('7.')))){Stop-LauncherParser 'LAUNCHER_PARSER_UNSUPPORTED_CONFIGURATION'}
 [IO.Directory]::SetCurrentDirectory($(if($edition-ceq'Desktop'){'C:\Windows\System32'}else{'/'}))
 $asm=[Management.Automation.Language.Parser].Assembly;$policyType=$asm.GetType('System.Management.Automation.Security.SystemPolicy',$false);$modeType=$asm.GetType('System.Management.Automation.Security.SystemEnforcementMode',$false)
 if($null-eq$policyType-or$null-eq$modeType-or-not$modeType.IsEnum-or([Enum]::GetNames($modeType)|Sort-Object)-join','-cne'Audit,Enforce,None'){Stop-LauncherParser 'LAUNCHER_PARSER_UNSUPPORTED_CONFIGURATION'}
 foreach($pair in @(@('None',0),@('Audit',1),@('Enforce',2))){if([int][Enum]::Parse($modeType,$pair[0])-ne$pair[1]){Stop-LauncherParser 'LAUNCHER_PARSER_UNSUPPORTED_CONFIGURATION'}}
 $getter=$policyType.GetMethod('GetSystemLockdownPolicy',[Reflection.BindingFlags]'Public,NonPublic,Static',$null,[type[]]@(),$null)
 if($null-eq$getter-or$getter.ReturnType-ne$modeType){Stop-LauncherParser 'LAUNCHER_PARSER_UNSUPPORTED_CONFIGURATION'}
 $policy=$getter.Invoke($null,@()).ToString();if($policy-cnotin@('None','Enforce')){Stop-LauncherParser 'LAUNCHER_PARSER_UNSUPPORTED_CONFIGURATION'}
 $iss=[Management.Automation.Runspaces.InitialSessionState]::Create();$iss.LanguageMode=[Management.Automation.PSLanguageMode]::ConstrainedLanguage
 $isolated=[Management.Automation.Runspaces.RunspaceFactory]::CreateRunspace($iss);$isolated.Open()
 if($isolated.SessionStateProxy.LanguageMode-ne[Management.Automation.PSLanguageMode]::ConstrainedLanguage){Stop-LauncherParser 'LAUNCHER_PARSER_UNSUPPORTED_CONFIGURATION'}
 $types=New-LauncherParserTypes
 $normal=Invoke-LauncherCarrier '"canary"';$errorProbe=Invoke-LauncherCarrier '$('; $throwProbe=Invoke-LauncherCarrier '' $true; $queueProbe=Invoke-LauncherCarrier '' $false $true
 $configuration=Invoke-LauncherCarrier 'configuration StephanosLauncherCanary {}'
 if($normal.Failure-or$normal.Errors.Count-ne0-or$null-eq$normal.Ast-or$errorProbe.Failure-or$errorProbe.Errors.Count-lt1-or$null-eq$throwProbe.Failure-or$throwProbe.Failure.Message-cne'LAUNCHER_PARSER_ACTUAL_THROW_CANARY'-or$queueProbe.RetryAttempts-ne1-or$null-eq$queueProbe.Failure-or$queueProbe.NestedBodyRan){Stop-LauncherParser 'LAUNCHER_PARSER_CANARY_UNPROVEN'}
 if(@($configuration.Errors|Where-Object{$_.ErrorId-match'Configuration.*ConstrainedLanguage|Configuration.*LanguageMode'}).Count-lt1){Stop-LauncherParser 'LAUNCHER_PARSER_UNSUPPORTED_CONFIGURATION'}
 foreach($probe in @($normal,$errorProbe,$throwProbe,$queueProbe,$configuration)){if(-not$probe.Restored-or-not$probe.SameThread-or-not$probe.SameScheduler){Stop-LauncherParser 'LAUNCHER_PARSER_CANARY_UNPROVEN'}}
 $deep=Invoke-LauncherCarrier (('('*8192)+'"literal"'+(')'*8192))
 $depthErrors=@($deep.Errors|Where-Object{$_.ErrorId-match'Depth|TooComplicated|Complex|Stack'})
 $deepOutcome=if($deep.RetryAttempts-gt0){if($null-eq$deep.Failure){Stop-LauncherParser 'LAUNCHER_PARSER_DEEP_PROBE_UNPROVEN'};'RETRY_REFUSED'}elseif($depthErrors.Count-gt0){'PARSER_DEPTH_REFUSAL'}elseif($null-eq$deep.Failure-and$deep.Errors.Count-eq0-and$null-ne$deep.Ast){'PARSED_WITHOUT_RETRY'}else{Stop-LauncherParser 'LAUNCHER_PARSER_DEEP_PROBE_UNPROVEN'}
 $deepProbe=[ordered]@{characters=16393;retryAttempts=$deep.RetryAttempts;retryRefused=($deep.RetryAttempts-gt0);outcome=$deepOutcome;failureCode=$(if($deep.Failure){$deep.Failure.GetType().Name}else{''});detailId=$(if($depthErrors.Count){$depthErrors[0].ErrorId}else{''});sameScheduler=$deep.SameScheduler;sameThread=$deep.SameThread;defaultRunspaceRestored=$deep.Restored}
 if(-not$deep.SameScheduler-or-not$deep.SameThread){Stop-LauncherParser 'LAUNCHER_PARSER_DEEP_PROBE_UNPROVEN'}
 $buffer=[Text.StringBuilder]::new()
 while(($character=[Console]::In.Read())-ge0){if($buffer.Length-ge524288){Stop-LauncherParser 'LAUNCHER_PARSER_INPUT_BOUND'};[void]$buffer.Append([char]$character)}
 $script:jtext=$buffer.ToString();if([Text.Encoding]::UTF8.GetByteCount($script:jtext)-gt524288){Stop-LauncherParser 'LAUNCHER_PARSER_INPUT_BOUND'};$script:jpos=0
 $request=Read-LauncherJsonValue 0;Read-LauncherJsonSpace
 if($script:jpos-ne$script:jtext.Length-or$request-isnot[hashtable]-or$request.Count-ne2-or-not$request.ContainsKey('schemaVersion')-or-not$request.ContainsKey('sources')-or$request.schemaVersion-cne'stephanos.launcher-parser-request.v1'-or$request.sources-isnot[object[]]-or$request.sources.Count-gt256){Stop-LauncherParser 'LAUNCHER_PARSER_INPUT_INVALID'}
 $index=0;foreach($row in $request.sources){if($row-isnot[hashtable]-or$row.Count-ne2-or-not$row.ContainsKey('id')-or-not$row.ContainsKey('source')-or$row.id-isnot[long]-or$row.id-ne$index-or$row.source-isnot[string]){Stop-LauncherParser 'LAUNCHER_PARSER_INPUT_INVALID'};Assert-LauncherAdmittedSource $row.source;$index++}
 $records=[Collections.Generic.List[object]]::new()
 foreach($row in $request.sources){
  $result=Invoke-LauncherCarrier $row.source
  if($result.Failure-or$result.RetryAttempts-ne0-or-not$result.SameThread-or-not$result.SameScheduler){Stop-LauncherParser 'LAUNCHER_PARSER_INPUT_PARSE_UNKNOWN'}
  if(@($result.Errors|Where-Object{$_.ErrorId-match'Configuration|Dsc|Using'}).Count){Stop-LauncherInputError 'LAUNCHER_PARSER_UNSUPPORTED_CONFIGURATION' $row.id $result.Errors}
  if(@($result.Errors|Where-Object{$_.ErrorId-cne'InvalidVariableReferenceWithDrive'}).Count){Stop-LauncherInputError 'LAUNCHER_PARSER_UNSUPPORTED_SYNTAX' $row.id $result.Errors}
  if($null-eq$result.Ast){Stop-LauncherParser 'LAUNCHER_PARSER_INPUT_PARSE_UNKNOWN'}
  $variables=[Collections.Generic.List[object]]::new();$driveErrors=[Collections.Generic.List[object]]::new()
  foreach($stringAst in $result.Ast.FindAll({param($ast)$ast-is[Management.Automation.Language.ExpandableStringExpressionAst]},$true)){
   foreach($nested in $stringAst.NestedExpressions){if($nested-is[Management.Automation.Language.VariableExpressionAst]){$extent=$nested.Extent;$variables.Add([ordered]@{text=$extent.Text;start=$extent.StartOffset;end=$extent.EndOffset;line=$extent.StartLineNumber})}}
  }
  foreach($parseError in $result.Errors){if($parseError.ErrorId-ceq'InvalidVariableReferenceWithDrive'){$extent=$parseError.Extent;$driveErrors.Add([ordered]@{id=$parseError.ErrorId;text=$extent.Text;start=$extent.StartOffset;end=$extent.EndOffset;line=$extent.StartLineNumber})}}
  if($variables.Count+$driveErrors.Count-gt100000){Stop-LauncherParser 'LAUNCHER_PARSER_OUTPUT_BOUND'}
  $records.Add([ordered]@{id=$row.id;variables=@($variables.ToArray());driveErrors=@($driveErrors.ToArray());retryAttempts=0})
 }
 $toolHashes=@{}
 foreach($entry in @(@('interpreterSha256',[Diagnostics.Process]::GetCurrentProcess().MainModule.FileName),@('parserAssemblySha256',$asm.Location))){
  if(-not[IO.Path]::IsPathRooted($entry[1])){Stop-LauncherParser 'LAUNCHER_PARSER_TOOL_IDENTITY_UNPROVEN'}
  $stream=[IO.File]::Open($entry[1],[IO.FileMode]::Open,[IO.FileAccess]::Read,[IO.FileShare]::Read);$identityPins.Add($stream);$sha=[Security.Cryptography.SHA256]::Create()
  try{$toolHashes[$entry[0]]=([BitConverter]::ToString($sha.ComputeHash($stream))).Replace('-','').ToLowerInvariant()}finally{$sha.Dispose()}
 }
 [ordered]@{schemaVersion='stephanos.launcher-parser-result.v1';version=$version;edition=$edition;policy=$policy;canaryProven=$true;defaultRunspaceRestored=$true;noQueueCanaryProven=$true;inputScriptEvaluated=$false;externalCompilerInvoked=$false;deepProbe=$deepProbe;interpreterSha256=$toolHashes.interpreterSha256;parserAssemblySha256=$toolHashes.parserAssemblySha256;records=@($records.ToArray())}|ConvertTo-Json -Depth 10 -Compress|ForEach-Object{[Console]::WriteLine($_)}
}catch{
 $failure=$_.Exception;while($null-ne$failure.InnerException){$failure=$failure.InnerException}
 $code=$failure.Message;if($code-cnotmatch'^LAUNCHER_PARSER_[A-Z0-9_]+$'){$code='LAUNCHER_PARSER_HOST_FAILED'}
 if($null-ne$script:inputFailure){$script:inputFailure|ConvertTo-Json -Depth 4 -Compress|ForEach-Object{[Console]::WriteLine($_)}}
 [Console]::Error.WriteLine($code);exit 2
}finally{
 if($null-ne$isolated){$isolated.Dispose()};foreach($pin in $identityPins){$pin.Dispose()}
}

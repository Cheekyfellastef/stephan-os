# Windows user-session presentation only. Daughters retain launch/Governor authority.
[CmdletBinding()]
param([switch]$ProofOnly)
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
[Windows.Forms.Application]::EnableVisualStyles()
$repo = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$app = Join-Path $repo 'apps\vr-research-lab\master-vr-splash'
$observer = Join-Path $app 'observe-windows.ps1'
$planner = Join-Path $app 'native-entry-plan.mjs'
$node = 'C:\Program Files\nodejs\node.exe'
$desktop = [Environment]::GetFolderPath([Environment+SpecialFolder]::Desktop)
$bg = [Drawing.Color]::FromArgb(5,13,25); $panel = [Drawing.Color]::FromArgb(14,31,51)
$ink = [Drawing.Color]::FromArgb(222,235,250); $muted = [Drawing.Color]::FromArgb(149,176,205)
$gold = [Drawing.Color]::FromArgb(255,212,125); $blue = [Drawing.Color]::FromArgb(88,184,255)
$script:busy = $false
$script:activeDaughter = $null
$script:catalogue = $null
$script:inputAvailable = $false

function Get-CurrentPlan {
    param([ValidateSet('catalogue','starfield','rdr2')][string]$Action)
    foreach($p in @($observer,$planner,$node)) { if(-not(Test-Path -LiteralPath $p -PathType Leaf)){throw 'Master VR dependency missing.'} }
    $observation = (& $observer -RepositoryRoot $repo | Out-String)
    if ([Text.Encoding]::UTF8.GetByteCount($observation) -gt 1048576) { throw 'Observation exceeds limit.' }
    $old = $OutputEncoding
    try {
        $OutputEncoding = New-Object Text.UTF8Encoding($false)
        $answer = ($observation | & $node $planner $Action | Out-String)
        if ($LASTEXITCODE -ne 0) { throw 'Daughter plan refused.' }
        return $answer | ConvertFrom-Json
    } finally { $OutputEncoding = $old }
}

function Invoke-ExistingDaughter {
    param([ValidateSet('starfield','rdr2')][string]$GameId)
    if($ProofOnly){throw 'Proof mode cannot invoke a daughter launcher.'}
    if($script:busy){return}
    $script:busy = $true
    try {
        # No path/arguments from UI. Reobserve the exact installed entry immediately before handoff.
        $p = Get-CurrentPlan $GameId
        if(-not $p.allowed){throw [string]$p.reason}
        $name = if($GameId -eq 'starfield'){'Starfield VR.lnk'}else{'RDR2 VR - Hands Free.lnk'}
        $expected = Join-Path $desktop $name
        if($p.shortcutPath -ine $expected -or -not(Test-Path -LiteralPath $expected -PathType Leaf)){throw 'Daughter shortcut identity changed.'}
        $shell = New-Object -ComObject WScript.Shell
        $link = $null
        try {
            $link = $shell.CreateShortcut($expected)
            if([string]$link.TargetPath -ine [string]$p.targetPath -or [string]$link.Arguments -cne [string]$p.arguments -or [string]$link.WorkingDirectory -ine [string]$p.workingDirectory){throw 'Daughter shortcut changed during revalidation.'}
        } finally { if($link){[void][Runtime.InteropServices.Marshal]::ReleaseComObject($link)}; [void][Runtime.InteropServices.Marshal]::ReleaseComObject($shell) }
        # Windows opens the very same .lnk, retaining target, arguments, cwd and window semantics.
        # Starfield's native splash owns provider admission; RDR2's existing helper owns startup.
        Start-Process -FilePath $expected -ErrorAction Stop
        return $true
    } finally { $script:busy = $false }
}
function New-Text {
    param([string]$Text,[int]$Size=13,[Drawing.Color]$Color=$ink)
    $l=New-Object Windows.Forms.Label
    $l.Text=$Text; $l.ForeColor=$Color; $l.Font=New-Object Drawing.Font('Segoe UI',$Size)
    $l.Dock='Top'; $l.AutoSize=$false; $l.Height=48; $l.Padding=New-Object Windows.Forms.Padding(4)
    return $l
}
function New-Action {
    param([string]$Title)
    $b=New-Object Windows.Forms.Button
    $b.Text=$Title; $b.Dock='Fill'; $b.MinimumSize=New-Object Drawing.Size(160,56)
    $b.BackColor=[Drawing.Color]::FromArgb(18,42,67); $b.ForeColor=$ink; $b.FlatStyle='Flat'
    $b.FlatAppearance.BorderColor=$blue; $b.Font=New-Object Drawing.Font('Segoe UI',14,[Drawing.FontStyle]::Bold)
    $b.Add_GotFocus({$this.FlatAppearance.BorderColor=[Drawing.Color]::Gold;$this.FlatAppearance.BorderSize=3})
    $b.Add_LostFocus({$this.FlatAppearance.BorderColor=[Drawing.Color]::FromArgb(88,184,255);$this.FlatAppearance.BorderSize=1})
    return $b
}
function New-Surface {
    param([string]$Title,[int]$Width=1040,[int]$Height=640)
    $f=New-Object Windows.Forms.Form
    $f.Text=$Title; $f.Size=New-Object Drawing.Size($Width,$Height)
    $f.MinimumSize=New-Object Drawing.Size(760,520); $f.StartPosition='CenterScreen'
    $f.BackColor=$bg; $f.ForeColor=$ink; $f.Font=New-Object Drawing.Font('Segoe UI',12)
    $f.AutoScaleMode='Dpi'; $f.KeyPreview=$true
    $f.Add_KeyDown({if($_.KeyCode -eq 'Escape'){$this.Close();$_.Handled=$true}})
    return $f
}
function Set-GameIcon {
    param($Picture,$Game)
    if(-not $Game.iconPngBase64){return}
    try {
        $bytes=[Convert]::FromBase64String([string]$Game.iconPngBase64)
        if($bytes.Length -gt 188000){return}
        $stream=New-Object IO.MemoryStream(,$bytes)
        try { $img=[Drawing.Image]::FromStream($stream);try{$Picture.Image=New-Object Drawing.Bitmap($img)}finally{$img.Dispose()} }
        finally{$stream.Dispose()}
        $Picture.Add_Disposed({if($this.Image){$this.Image.Dispose()}})
    } catch {}
}
function New-GameCard {
    param($Game)
    $card=New-Object Windows.Forms.TableLayoutPanel
    $card.Dock='Fill'; $card.BackColor=$panel; $card.Margin=New-Object Windows.Forms.Padding(12)
    $card.Padding=New-Object Windows.Forms.Padding(20); $card.ColumnCount=1; $card.RowCount=5
    foreach($h in @(118,56,42,96)){[void]$card.RowStyles.Add((New-Object Windows.Forms.RowStyle('Absolute',$h)))}
    [void]$card.RowStyles.Add((New-Object Windows.Forms.RowStyle('Percent',100)))
    $picture=New-Object Windows.Forms.PictureBox; $picture.Dock='Fill'; $picture.SizeMode='Zoom'; Set-GameIcon $picture $Game
    $iconNote=if($picture.Image){''}else{'Original game icon unavailable'}
    $title=New-Text $Game.title 22 $gold; $title.Dock='Fill'
    $status=New-Text ([string]$Game.readiness.label+' '+$iconNote) 11 $muted; $status.Dock='Fill'
    $desc=New-Text $Game.daughter.description 12 $ink; $desc.Dock='Fill'
    $go=New-Action ('Open '+$Game.daughter.title+' daughter')
    $go.Tag=[string]$Game.id
    $go.Add_Click({
        try {
            if($this.Tag -eq 'starfield'){[void](Invoke-ExistingDaughter 'starfield')}
            elseif($this.Tag -eq 'rdr2'){Show-Rdr2Daughter}
            else {throw 'Unknown daughter.'}
        } catch {[void][Windows.Forms.MessageBox]::Show([string]$_.Exception.Message,'Daughter unavailable','OK','Warning')}
    })
    if($Game.daughter.type -eq 'existing-splash'){$go.Enabled=[bool]$Game.readiness.delegate}
    $card.Controls.Add($picture,0,0);$card.Controls.Add($title,0,1);$card.Controls.Add($status,0,2);$card.Controls.Add($desc,0,3);$card.Controls.Add($go,0,4)
    return $card
}
function New-Rdr2Daughter {
    $g=$script:catalogue.games | Where-Object id -eq 'rdr2' | Select-Object -First 1
    $f=New-Surface 'STEPHANOS | RDR2 VR - Daughter' 900 680
    $layout=New-Object Windows.Forms.TableLayoutPanel
    $layout.Dock='Fill';$layout.Padding=New-Object Windows.Forms.Padding(26);$layout.ColumnCount=1;$layout.RowCount=6
    foreach($h in @(72,52,130,112,76)){[void]$layout.RowStyles.Add((New-Object Windows.Forms.RowStyle('Absolute',$h)))}
    [void]$layout.RowStyles.Add((New-Object Windows.Forms.RowStyle('Percent',100)))
    $title=New-Text 'Red Dead Redemption 2 VR' 24 $gold;$title.Dock='Fill'
    $status=New-Text ($g.readiness.label+' | Actual game acknowledgement not verified') 12 $muted;$status.Dock='Fill'
    $tech=New-Object Windows.Forms.TextBox;$tech.Multiline=$true;$tech.ReadOnly=$true;$tech.TabStop=$false;$tech.Dock='Fill';$tech.BackColor=$panel;$tech.ForeColor=$ink;$tech.BorderStyle='FixedSingle'
    $tech.Text=($g.technology|ForEach-Object {($_[0]+': '+$_[1])}) -join [Environment]::NewLine
    $lab=New-Text ('Evidence: '+$g.evidence.label+' | '+$g.evidence.date+' | Existing VR Research Lab and Gaming Governor') 13 $ink;$lab.Dock='Fill'
    $launch=New-Action 'Start RDR2 VR - Hands Free';$launch.Name='Rdr2Start';$launch.Enabled=[bool]$g.readiness.delegate;$launch.Tag=$false
    $launch.Add_Click({
        if($ProofOnly){return}
        # Two deliberate activations, each edge-triggered by Xbox or a mouse click.
        # Back remains safe, and no modal mouse-only confirmation is needed.
        if(-not [bool]$this.Tag){$this.Tag=$true;$this.Text='Confirm: start RDR2 game now';return}
        $this.Tag=$false;$this.Text='Start RDR2 VR - Hands Free'
        try {[void](Invoke-ExistingDaughter 'rdr2')}catch{[void][Windows.Forms.MessageBox]::Show([string]$_.Exception.Message,'RDR2 unavailable','OK','Warning')}
    })
    $back=New-Action 'Back to Master VR Splash';$back.Name='Rdr2Back';$back.Add_Click({$this.FindForm().Close()})
    $layout.Controls.Add($title,0,0);$layout.Controls.Add($status,0,1);$layout.Controls.Add($tech,0,2);$layout.Controls.Add($lab,0,3);$layout.Controls.Add($launch,0,4);$layout.Controls.Add($back,0,5)
    $f.Controls.Add($layout);$f.CancelButton=$back
    $f.Add_Shown({$this.Controls.Find('Rdr2Back',$true)[0].Focus()|Out-Null})
    return $f
}
function Show-Rdr2Daughter {
    $child=New-Rdr2Daughter;$script:activeDaughter=$child
    try{[void]$child.ShowDialog($master)}finally{$script:activeDaughter=$null;$child.Dispose()}
}
function Refresh-Catalogue {
    try{$script:catalogue=Get-CurrentPlan 'catalogue'}
    catch {
        # Fail closed; dedicated RDR2 research surface still opens with explicit unknown readiness.
        $script:catalogue=[pscustomobject]@{governor=[pscustomobject]@{label='Governor unknown'};games=@(
            [pscustomobject]@{id='starfield';title='Starfield';daughter=[pscustomobject]@{title='Starfield VR';type='existing-splash';description='Existing native daughter entry unavailable.'};readiness=[pscustomobject]@{label='Entry unknown';delegate=$false};iconPngBase64=$null},
            [pscustomobject]@{id='rdr2';title='Red Dead Redemption 2';daughter=[pscustomobject]@{title='RDR2 VR';type='launcher-workspace';description='Dedicated game research workspace. Entry unavailable.'};readiness=[pscustomobject]@{label='Entry unknown';delegate=$false};iconPngBase64=$null;technology=@(,@('Evidence','Canonical VR Research Lab evidence unavailable.'));evidence=[pscustomobject]@{label='Unknown';date=''}})}
    }
}
Refresh-Catalogue
$master=New-Surface 'STEPHANOS | Master VR Splash' 1120 700
$rootLayout=New-Object Windows.Forms.TableLayoutPanel;$rootLayout.Dock='Fill';$rootLayout.ColumnCount=1;$rootLayout.RowCount=3;$rootLayout.Padding=New-Object Windows.Forms.Padding(20)
[void]$rootLayout.RowStyles.Add((New-Object Windows.Forms.RowStyle('Absolute',92)))
[void]$rootLayout.RowStyles.Add((New-Object Windows.Forms.RowStyle('Percent',100)))
[void]$rootLayout.RowStyles.Add((New-Object Windows.Forms.RowStyle('Absolute',68)))
$heading=New-Text 'STEPHANOS OS  /  MASTER VR SPLASH' 25 $gold;$heading.Dock='Fill'
$cards=New-Object Windows.Forms.TableLayoutPanel;$cards.Dock='Fill';$cards.ColumnCount=2;$cards.RowCount=1
[void]$cards.ColumnStyles.Add((New-Object Windows.Forms.ColumnStyle('Percent',50)));[void]$cards.ColumnStyles.Add((New-Object Windows.Forms.ColumnStyle('Percent',50)))
$footer=New-Text ('VR Research Lab | '+$script:catalogue.governor.label+' | Mouse / keyboard / Xbox') 12 $muted;$footer.Dock='Fill'
$rootLayout.Controls.Add($heading,0,0);$rootLayout.Controls.Add($cards,0,1);$rootLayout.Controls.Add($footer,0,2);$master.Controls.Add($rootLayout)
$i=0;foreach($g in $script:catalogue.games){$cards.Controls.Add((New-GameCard $g),$i,0);$i++}

# Standard Xbox via XInput. Input is local, edge-triggered, ignored unless our own form is active.
try {
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class StephanosMasterVrInput {
 [StructLayout(LayoutKind.Sequential)] public struct Pad { public ushort buttons; public byte lt,rt; public short lx,ly,rx,ry; }
 [StructLayout(LayoutKind.Sequential)] public struct State { public uint packet; public Pad pad; }
 [DllImport("xinput1_4.dll")] public static extern uint XInputGetState(uint index, out State state);
}
'@
$script:inputAvailable=$true
} catch {}
$timer=New-Object Windows.Forms.Timer;$timer.Interval=80
$script:lastButtons=0;$script:hasNeutral=$false
$timer.Add_Tick({
    if(-not $script:inputAvailable){return}
    $f=[Windows.Forms.Form]::ActiveForm
    if($f -ne $master -and $f -ne $script:activeDaughter){$script:hasNeutral=$false;return}
    try{
        $state=New-Object 'StephanosMasterVrInput+State'
        if([StephanosMasterVrInput]::XInputGetState(0,[ref]$state) -ne 0){$script:hasNeutral=$false;return}
        $b=[int]$state.pad.buttons
        if(-not $script:hasNeutral){if($b -eq 0){$script:hasNeutral=$true;$script:lastButtons=0};return}
        $edge=$b -band (-bnot $script:lastButtons);$script:lastButtons=$b
        if($edge -band 0x2000){$f.Close();return}
        if(($edge -band 0x0001) -or ($edge -band 0x0004)){[void]$f.SelectNextControl($f.ActiveControl,$false,$true,$true,$true)}
        elseif(($edge -band 0x0002) -or ($edge -band 0x0008)){[void]$f.SelectNextControl($f.ActiveControl,$true,$true,$true,$true)}
        if($edge -band 0x1000){$c=$f.ActiveControl;while($c -is [Windows.Forms.ContainerControl] -and $c.ActiveControl){$c=$c.ActiveControl};if($c -is [Windows.Forms.Button] -and $c.Enabled){$c.PerformClick()}}
    }catch{$script:hasNeutral=$false}
})
try {
    if($ProofOnly){
        # Construct and render both new surfaces, no game/Starfield shortcut invocation.
        $master.Show();[Windows.Forms.Application]::DoEvents()
        $child=New-Rdr2Daughter
        try{$child.Show();[Windows.Forms.Application]::DoEvents()
            [ordered]@{schemaVersion='stephanos.master-vr-splash-ui-proof.v1';masterRendered=$master.Visible;masterCardCount=$cards.Controls.Count;rdr2DaughterRendered=$child.Visible;rdr2StartControlPresent=($child.Controls.Find('Rdr2Start',$true).Count -eq 1);starfieldEntryDelegable=[bool]($script:catalogue.games|Where-Object id -eq 'starfield'|ForEach-Object readiness|ForEach-Object delegate);xinputTypeLoaded=$script:inputAvailable;nativeStarfieldSplashOpened=$false;gamesLaunched=$false} | ConvertTo-Json -Compress
        }finally{$child.Close();$child.Dispose()}
    }else{$timer.Start();[void]$master.ShowDialog()}
}finally{$timer.Stop();$timer.Dispose();$master.Close();$master.Dispose()}

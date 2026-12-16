Option Explicit
' Hidden launcher for the Qoder read-only bridge.
' Usage: wscript.exe start-hidden.vbs ["C:\path\to\node.exe"]
Dim fso, sh, bridgeDir, rootDir, nodeExe, mainJs, cmd
Set fso = CreateObject("Scripting.FileSystemObject")
Set sh = CreateObject("WScript.Shell")
bridgeDir = fso.GetParentFolderName(WScript.ScriptFullName)
rootDir = fso.GetParentFolderName(bridgeDir)
If Not fso.FileExists(rootDir & "\main.js") Then rootDir = fso.GetParentFolderName(rootDir)
mainJs = rootDir & "\main.js"
If Not fso.FileExists(mainJs) Then WScript.Quit 1
nodeExe = "node.exe"
If WScript.Arguments.Count > 0 Then
    If Len(WScript.Arguments(0)) > 0 Then nodeExe = WScript.Arguments(0)
End If
sh.CurrentDirectory = rootDir
cmd = """" & nodeExe & """ """ & mainJs & """ --bridge"
sh.Run cmd, 0, False

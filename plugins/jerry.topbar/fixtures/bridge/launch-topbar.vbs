Set shell = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")
base = fso.GetParentFolderName(WScript.ScriptFullName)
helper = base & "\DaozaiTopBar.ps1"
shell.Run "powershell.exe -NoLogo -NoProfile -WindowStyle Hidden -ExecutionPolicy RemoteSigned -File """ & helper & """", 0, False
